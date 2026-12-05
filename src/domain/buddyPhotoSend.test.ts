import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { OFFLINE_MESSAGE, UserFacingError } from '@/domain/errors';
import { progressResize, PROGRESS_JPEG_QUALITY, PROGRESS_MAX_EDGE } from '@/domain/progressPhotos';
import {
  PHOTO_SEND_FAILED_LINE,
  PHOTO_SEND_MISSING_FILE,
  PHOTO_SEND_REMOVE_LABEL,
  PHOTO_SEND_RETRY_LABEL,
  createPhotoSendQueue,
  deliverBuddyPhoto,
  dropQueuedIfOnServer,
  enqueuePhotoSend,
  isAlreadyCreatedError,
  isAlreadyPublishedError,
  isAlreadyUploadedError,
  mergeSharedPhotoRows,
  parsePersistedPhotoSends,
  photoSendFailedMessage,
  recoverPersistedPhotoSends,
  serializePhotoSends,
  shouldAutoRetryPhotoSend,
  visibleFailedPhotoToast,
  type BuddyPhotoTransport,
  type QueuedPhotoSend,
} from './buddyPhotoSend';
import type { SharedPhotoCard } from './sharedPhotos';

function send(overrides: Partial<QueuedPhotoSend> = {}): QueuedPhotoSend {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    caption: 'Gate',
    previewUri: 'file:///tmp/gate.jpg',
    buddyIds: ['buddy-1'],
    buddyNames: ['Paul'],
    allowSave: true,
    source: 'library',
    gratitude: false,
    onProfile: false,
    createdAt: '2026-11-28T16:00:00.000Z',
    status: 'sending',
    autoRetries: 0,
    ...overrides,
  };
}

function transport(overrides: Partial<BuddyPhotoTransport> = {}): BuddyPhotoTransport & {
  calls: string[];
} {
  const calls: string[] = [];
  return {
    calls,
    create: async () => {
      calls.push('create');
    },
    upload: async () => {
      calls.push('upload');
    },
    publish: async () => {
      calls.push('publish');
      return true;
    },
    notify: () => {
      calls.push('notify');
    },
    removeUpload: async () => {
      calls.push('removeUpload');
    },
    deleteRecord: async () => {
      calls.push('deleteRecord');
    },
    ...overrides,
  };
}

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

describe('buddy photo delivery', () => {
  it('creates and uploads together, then publishes, then asks for the push', async () => {
    const started: string[] = [];
    let releaseCreate: () => void = () => undefined;
    let releaseUpload: () => void = () => undefined;
    const created = new Promise<void>((resolve) => {
      releaseCreate = resolve;
    });
    const uploaded = new Promise<void>((resolve) => {
      releaseUpload = resolve;
    });
    const client = transport({
      create: async () => {
        started.push('create');
        await created;
      },
      upload: async () => {
        started.push('upload');
        await uploaded;
      },
    });
    const done = deliverBuddyPhoto({
      photoId: 'photo-1',
      caption: 'Lane ',
      bytes: jpeg,
      buddyIds: ['buddy-1'],
      allowSave: true,
    }, client);
    await Promise.resolve();
    await Promise.resolve();
    expect(started.sort()).toEqual(['create', 'upload']);
    expect(client.calls).not.toContain('publish');
    releaseCreate();
    releaseUpload();
    await done;
    expect(client.calls.filter((name) => name === 'publish' || name === 'notify')).toEqual(['publish', 'notify']);
  });

  it('does not ask for a push when nobody was ticked', async () => {
    const client = transport();
    await deliverBuddyPhoto({
      photoId: 'photo-1',
      caption: 'Lane',
      bytes: jpeg,
      buddyIds: [],
      allowSave: true,
    }, client);
    expect(client.calls).toContain('publish');
    expect(client.calls).not.toContain('notify');
  });

  it('does not start a second post when the same photo id is already created, uploaded, or published', async () => {
    const client = transport({
      create: async () => {
        throw new Error('Choose a photo first.');
      },
      upload: async () => {
        throw Object.assign(new Error('The resource already exists'), { statusCode: '409' });
      },
      publish: async () => {
        throw new Error('Choose a photo first.');
      },
    });
    await deliverBuddyPhoto({
      photoId: 'photo-1',
      caption: 'Lane',
      bytes: jpeg,
      buddyIds: ['buddy-1'],
      allowSave: true,
    }, client);
    expect(client.calls.filter((name) => name === 'notify' || name === 'deleteRecord' || name === 'removeUpload')).toEqual([]);
    expect(isAlreadyCreatedError(new Error('Choose a photo first.'))).toBe(true);
    expect(isAlreadyPublishedError(new Error('Choose a photo first.'))).toBe(true);
    expect(isAlreadyUploadedError(Object.assign(new Error('The resource already exists'), { statusCode: '409' }))).toBe(true);
    expect(isAlreadyCreatedError(new Error('Choose a buddy who is still connected.'))).toBe(false);
  });

  it('cleans up and does not notify when upload fails', async () => {
    const client = transport({
      upload: async () => {
        throw new Error('Network request failed');
      },
    });
    await expect(deliverBuddyPhoto({
      photoId: 'photo-1',
      caption: 'Lane',
      bytes: jpeg,
      buddyIds: ['buddy-1'],
      allowSave: true,
    }, client)).rejects.toThrow('Network request failed');
    expect(client.calls).toContain('removeUpload');
    expect(client.calls).toContain('deleteRecord');
    expect(client.calls).not.toContain('publish');
    expect(client.calls).not.toContain('notify');
  });

  it('refuses a photo that is still too large', async () => {
    const client = transport();
    const bytes = new Uint8Array(2_097_153);
    await expect(deliverBuddyPhoto({
      photoId: 'photo-1',
      caption: 'Lane',
      bytes,
      buddyIds: ['buddy-1'],
      allowSave: true,
    }, client)).rejects.toThrow('That photo is still too large.');
    expect(client.calls).toEqual([]);
  });
});

describe('buddy photo send queue', () => {
  it('shows a send as finished, flags a failure, retries the same id, and does not post twice', async () => {
    const sends: string[] = [];
    const queue = createPhotoSendQueue({
      send: async (item) => {
        sends.push(item.id);
      },
      bytesFor: async () => jpeg,
    });
    const draft = send();
    queue.enqueue({ ...draft, bytes: jpeg });
    await vi.waitFor(() => expect(queue.getItems()).toEqual([]));
    expect(sends).toEqual([draft.id]);

    const failing = createPhotoSendQueue({
      send: async () => {
        throw new UserFacingError('Could not send that photo.', 'generic');
      },
      bytesFor: async () => jpeg,
    });
    failing.enqueue({ ...draft, bytes: jpeg });
    await vi.waitFor(() => expect(failing.getItems()[0]?.status).toBe('failed'));
    expect(failing.getItems()).toHaveLength(1);
    expect(failing.getItems()[0]?.id).toBe(draft.id);
    expect(failing.getItems()[0]?.errorMessage).toBe('Could not send that photo.');
    const merged = mergeSharedPhotoRows([], failing.getItems());
    expect(merged[0]?.sendStatus).toBe('failed');
    expect(merged[0]?.id).toBe(draft.id);
    expect(PHOTO_SEND_FAILED_LINE).toBe("This photo didn't send.");

    let failOnce = true;
    const retried = createPhotoSendQueue({
      send: async (item) => {
        sends.push(`retry:${item.id}`);
        if (failOnce) {
          failOnce = false;
          throw new UserFacingError('Could not send that photo.', 'generic');
        }
      },
      bytesFor: async () => jpeg,
    });
    retried.enqueue({ ...draft, bytes: jpeg });
    await vi.waitFor(() => expect(retried.getItems()[0]?.status).toBe('failed'));
    retried.retry(draft.id);
    await vi.waitFor(() => expect(retried.getItems()).toEqual([]));
    expect(sends.filter((id) => id === `retry:${draft.id}`)).toHaveLength(2);

    const once = enqueuePhotoSend([draft], draft);
    expect(once).toHaveLength(1);
  });

  it('retries a dropped connection once, then flags the send if it still fails', async () => {
    const attempts: number[] = [];
    const queue = createPhotoSendQueue({
      send: async () => {
        attempts.push(1);
        throw new Error('Network request failed');
      },
      bytesFor: async () => jpeg,
    });
    const item = send();
    expect(shouldAutoRetryPhotoSend(item, new Error('Network request failed'))).toBe(true);
    expect(shouldAutoRetryPhotoSend({ autoRetries: 1 }, new Error('Network request failed'))).toBe(false);
    expect(shouldAutoRetryPhotoSend(item, new UserFacingError('Choose a buddy who is still connected.', 'generic'))).toBe(false);
    queue.enqueue({ ...item, bytes: jpeg });
    await vi.waitFor(() => expect(queue.getItems()[0]?.status).toBe('failed'));
    expect(attempts).toHaveLength(2);
    expect(queue.getItems()[0]?.errorMessage).toBe(OFFLINE_MESSAGE);
  });

  it('keeps one row when the same id is enqueued again, and drops it once the server has it', () => {
    const first = enqueuePhotoSend([], send());
    const second = enqueuePhotoSend(first, send({ caption: 'Other' }));
    expect(second).toHaveLength(1);
    expect(second[0]?.caption).toBe('Gate');
    const left = dropQueuedIfOnServer(first, new Set([first[0]!.id]));
    expect(left).toEqual([]);
    const sending = mergeSharedPhotoRows([], first);
    expect(sending[0]?.sendStatus).toBe('sending');
    expect(sending[0]?.imageUrl).toBe('file:///tmp/gate.jpg');
    expect(sending[0]?.mine).toBe(true);
  });

  it('writes a clear toast, hides it on Shared Photos, and can show a failure after a relaunch', () => {
    expect(photoSendFailedMessage(['Paul'])).toBe("Your photo to Paul didn't send. Tap to retry");
    expect(photoSendFailedMessage(['Paul', 'Emma'])).toBe("Your photo to Paul and Emma didn't send. Tap to retry");
    expect(photoSendFailedMessage(['Paul', 'Emma', 'Ceri'])).toBe("Your photo to your buddy list didn't send. Tap to retry");
    expect(PHOTO_SEND_RETRY_LABEL).toBe('Retry');
    expect(PHOTO_SEND_REMOVE_LABEL).toBe('Remove');
    const failed = [send({ status: 'failed' })];
    expect(visibleFailedPhotoToast(failed, { onSharedPhotosScreen: false, dismissedIds: [] })?.id).toBe(failed[0]!.id);
    expect(visibleFailedPhotoToast(failed, { onSharedPhotosScreen: true, dismissedIds: [] })).toBeNull();
    expect(visibleFailedPhotoToast(failed, { onSharedPhotosScreen: false, dismissedIds: [failed[0]!.id] })).toBeNull();
    const raw = serializePhotoSends([send()]);
    const restored = parsePersistedPhotoSends(raw);
    expect(restored[0]?.status).toBe('failed');
    expect(recoverPersistedPhotoSends([send()])[0]?.status).toBe('failed');
    expect(PHOTO_SEND_MISSING_FILE).toContain('Choose it again');
  });

  it('flags a send when the file is no longer on the phone', async () => {
    const queue = createPhotoSendQueue({
      send: async () => {
        throw new Error('should not send');
      },
      bytesFor: async () => null,
    });
    const item = send({ status: 'failed' });
    queue.hydrate([item]);
    queue.retry(item.id);
    await vi.waitFor(() => expect(queue.getItems()[0]?.errorMessage).toBe(PHOTO_SEND_MISSING_FILE));
  });
});

describe('buddy photo resize and the share flow', () => {
  it('shrinks a long edge above 1600 and keeps a smaller photo as it is', () => {
    expect(progressResize(4000, 3000)).toEqual({ width: PROGRESS_MAX_EDGE });
    expect(progressResize(1200, 800)).toBeNull();
    expect(PROGRESS_JPEG_QUALITY).toBe(0.8);
  });

  it('prepares a shared photo with a resize and no location data, then sends in the background', () => {
    const prepare = readFileSync('src/ui/prepareProgressPhoto.ts', 'utf8');
    expect(prepare).toContain('export async function encodeProfileCrop');
    expect(prepare).toContain('progressResize');
    expect(prepare).toContain('stripJpegLocation');
    expect(prepare).toContain('PROGRESS_JPEG_QUALITY');
    const sheet = readFileSync('src/ui/SharePhotoCard.tsx', 'utf8');
    expect(sheet).toContain('encodeProfileCrop');
    expect(sheet).toContain('enqueueSharedPhoto');
    expect(sheet).not.toMatch(/await repo\.sendSharedPhoto/);
    const submitStart = sheet.indexOf('async function submit');
    const submit = sheet.slice(submitStart, sheet.indexOf('return (', submitStart));
    const enqueueAt = submit.indexOf('enqueueSharedPhoto');
    const sendFailure = submit.indexOf('Could not send that photo.');
    const closeAt = submit.indexOf('onClose()');
    expect(enqueueAt).toBeGreaterThan(-1);
    expect(sendFailure).toBeGreaterThan(enqueueAt);
    expect(closeAt).toBeGreaterThan(sendFailure);
    expect(submit).not.toContain('saveJpegToLibrary');
    expect(submit).not.toContain('addProfilePhoto');
    expect(submit).not.toContain('addGratitudePhoto');
    expect(submit).not.toContain('SENT_NOT_IN_LIBRARY');
    expect(submit).not.toContain("router.push('/shared-photos'");
    const photos = readFileSync('src/ui/SharedPhotos.tsx', 'utf8');
    expect(photos).toContain('sendStatus');
    expect(photos).toContain('PHOTO_SEND_FAILED_LINE');
    expect(photos).toContain('PHOTO_SEND_RETRY_LABEL');
    expect(photos).toContain('PHOTO_SEND_REMOVE_LABEL');
    const layout = readFileSync('src/app/_layout.tsx', 'utf8');
    expect(layout).toContain('PhotoSendQueueProvider');
    expect(layout).toContain('PhotoSendToast');
    const repo = readFileSync('src/data/supabase-repository.ts', 'utf8');
    const method = repo.slice(repo.indexOf('async sendSharedPhoto'), repo.indexOf('async deleteSharedPhoto'));
    expect(method).toContain('deliverBuddyPhoto');
    expect(method).toContain('input.photoId ?? randomId()');
    expect(method).toContain('isAlreadyCreatedError');
    expect(method).toContain('isAlreadyUploadedError');
    expect(method).toContain('isAlreadyPublishedError');
  });
});

describe('queued rows stay compatible with the sent list', () => {
  it('does not hide a server photo behind a stale queue row', () => {
    const server: SharedPhotoCard[] = [{
      id: '11111111-1111-4111-8111-111111111111',
      mine: true,
      caption: 'Gate',
      createdAt: '2026-11-28T16:00:00.000Z',
      buddyNames: ['Paul'],
      imageUrl: 'https://example.invalid/gate.jpg',
    }];
    const merged = mergeSharedPhotoRows(server, [send({ status: 'sending' })]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.imageUrl).toBe('https://example.invalid/gate.jpg');
    expect(merged[0]?.sendStatus).toBeUndefined();
  });
});
