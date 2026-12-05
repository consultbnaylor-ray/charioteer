import { PROGRESS_MAX_BYTES } from '@/domain/progressPhotos';
import { isTransientNetworkError, shownError, UserFacingError } from '@/domain/errors';
import { buddyPhotoCaption, type PhotoSource, type SharedPhotoCard } from '@/domain/sharedPhotos';
import { stripJpegLocation } from '@/domain/photoLocation';

/** Light persistence of in-flight and failed sends. The JPEG itself is kept in a cache file, not here. */
export const PHOTO_SEND_QUEUE_KEY = 'charioteer.sharedPhotos.sendQueue';

export const PHOTO_SEND_FAILED_LINE = "This photo didn't send.";
export const PHOTO_SEND_RETRY_LABEL = 'Retry';
export const PHOTO_SEND_REMOVE_LABEL = 'Remove';
export const PHOTO_SEND_MISSING_FILE = 'The photo is no longer on this phone. Choose it again.';

export type QueuedPhotoSend = {
  id: string;
  caption: string;
  previewUri: string;
  buddyIds: readonly string[];
  buddyNames: readonly string[];
  allowSave: boolean;
  /** Camera shots may also be added to Photos. A picked photo is not copied again. */
  source: PhotoSource;
  /** Link the stored file into Gratitude. The bytes are not uploaded again. */
  gratitude: boolean;
  /** Optional public-profile copy. It does not hold the share sheet open. */
  onProfile: boolean;
  createdAt: string;
  status: 'sending' | 'failed';
  autoRetries: number;
  errorMessage?: string;
};

export type BuddyPhotoDelivery = {
  photoId: string;
  caption: string;
  bytes: Uint8Array;
  buddyIds: readonly string[];
  allowSave: boolean;
};

export type BuddyPhotoTransport = {
  create: (input: { photoId: string; caption: string; buddyIds: readonly string[]; allowSave: boolean }) => Promise<void>;
  upload: (input: { photoId: string; bytes: Uint8Array }) => Promise<void>;
  /** True when this call newly published the photo. False when it was already published. */
  publish: (photoId: string) => Promise<boolean>;
  notify: (photoId: string) => void;
  removeUpload: (photoId: string) => Promise<void>;
  deleteRecord: (photoId: string) => Promise<void>;
};

function errorMessage(error: unknown): string {
  if (error == null) return '';
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string') {
    return (error as { message: string }).message;
  }
  return String(error);
}

function errorStatus(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const record = error as { statusCode?: unknown; status?: unknown };
  if (record.statusCode != null) return String(record.statusCode);
  if (record.status != null) return String(record.status);
  return '';
}

/** The create RPC refuses a photo id that is already on the table. */
export function isAlreadyCreatedError(error: unknown): boolean {
  return /^choose a photo first\.?$/i.test(errorMessage(error).trim());
}

/** Storage already has this owner's file for the same id. */
export function isAlreadyUploadedError(error: unknown): boolean {
  const status = errorStatus(error);
  if (status === '409') return true;
  return /already exists|duplicate/i.test(errorMessage(error));
}

/** Publish refuses when the row is already published, or is not an unpublished row this person owns. */
export function isAlreadyPublishedError(error: unknown): boolean {
  return /^choose a photo first\.?$/i.test(errorMessage(error).trim());
}

/**
 * Create the row and upload the file together, then publish once both have finished.
 * The same photo id can be sent again without creating a second post.
 */
export async function deliverBuddyPhoto(input: BuddyPhotoDelivery, transport: BuddyPhotoTransport): Promise<void> {
  if (input.bytes.byteLength > PROGRESS_MAX_BYTES) {
    throw new UserFacingError('That photo is still too large.', 'generic');
  }
  const bytes = stripJpegLocation(input.bytes);
  if (bytes.byteLength > PROGRESS_MAX_BYTES) {
    throw new UserFacingError('That photo is still too large.', 'generic');
  }
  const caption = buddyPhotoCaption(input.caption);

  const created = allowKnown(
    () => transport.create({
      photoId: input.photoId,
      caption,
      buddyIds: input.buddyIds,
      allowSave: input.allowSave,
    }),
    isAlreadyCreatedError,
  );
  const uploaded = allowKnown(
    () => transport.upload({ photoId: input.photoId, bytes }),
    isAlreadyUploadedError,
  );
  const results = await Promise.allSettled([created, uploaded]);
  const createResult = results[0];
  const uploadResult = results[1];

  if (createResult.status === 'rejected' || uploadResult.status === 'rejected') {
    await Promise.all([
      transport.removeUpload(input.photoId).catch(() => undefined),
      transport.deleteRecord(input.photoId).catch(() => undefined),
    ]);
    if (createResult.status === 'rejected') throw createResult.reason;
    throw (uploadResult as PromiseRejectedResult).reason;
  }

  try {
    let fresh = true;
    try {
      fresh = await transport.publish(input.photoId);
    } catch (error) {
      if (!isAlreadyPublishedError(error)) throw error;
      fresh = false;
    }
    if (fresh && input.buddyIds.length > 0) transport.notify(input.photoId);
  } catch (error) {
    await Promise.all([
      transport.removeUpload(input.photoId).catch(() => undefined),
      transport.deleteRecord(input.photoId).catch(() => undefined),
    ]);
    throw error;
  }
}

async function allowKnown(run: () => Promise<void>, known: (error: unknown) => boolean): Promise<void> {
  try {
    await run();
  } catch (error) {
    if (!known(error)) throw error;
  }
}

export function photoSendFailedMessage(buddyNames: readonly string[]): string {
  const names = buddyNames.map((name) => name.trim()).filter(Boolean);
  const who = names.length === 1
    ? names[0]
    : names.length === 2
      ? `${names[0]} and ${names[1]}`
      : 'your buddy list';
  return `Your photo to ${who} didn't send. Tap to retry`;
}

export function shouldAutoRetryPhotoSend(item: { autoRetries: number }, error: unknown): boolean {
  return item.autoRetries < 1 && isTransientNetworkError(error);
}

export function enqueuePhotoSend(
  items: readonly QueuedPhotoSend[],
  draft: Omit<QueuedPhotoSend, 'status' | 'autoRetries' | 'errorMessage'>,
): QueuedPhotoSend[] {
  if (items.some((item) => item.id === draft.id)) return items.slice();
  return [{ ...draft, status: 'sending', autoRetries: 0 }, ...items];
}

export function dropPhotoSend(items: readonly QueuedPhotoSend[], id: string): QueuedPhotoSend[] {
  return items.filter((item) => item.id !== id);
}

export function markPhotoSendFailed(
  items: readonly QueuedPhotoSend[],
  id: string,
  errorMessageText: string,
): QueuedPhotoSend[] {
  return items.map((item) => (
    item.id === id ? { ...item, status: 'failed' as const, errorMessage: errorMessageText } : item
  ));
}

export function markPhotoSendRetrying(items: readonly QueuedPhotoSend[], id: string): QueuedPhotoSend[] {
  return items.map((item) => (
    item.id === id ? { ...item, status: 'sending' as const, autoRetries: 0, errorMessage: undefined } : item
  ));
}

export function notePhotoSendAutoRetry(items: readonly QueuedPhotoSend[], id: string): QueuedPhotoSend[] {
  return items.map((item) => (
    item.id === id ? { ...item, status: 'sending' as const, autoRetries: item.autoRetries + 1 } : item
  ));
}

/** A relaunch turns an unfinished send into a failure the person can retry. */
export function recoverPersistedPhotoSends(items: readonly QueuedPhotoSend[]): QueuedPhotoSend[] {
  return items.map((item) => (
    item.status === 'sending'
      ? { ...item, status: 'failed' as const, errorMessage: item.errorMessage || "This photo didn't finish sending." }
      : item
  ));
}

export function parsePersistedPhotoSends(raw: string | null): QueuedPhotoSend[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const rows: QueuedPhotoSend[] = [];
    for (const value of parsed) {
      if (!value || typeof value !== 'object') continue;
      const row = value as Record<string, unknown>;
      if (typeof row.id !== 'string' || !row.id) continue;
      const status = row.status === 'sending' || row.status === 'failed' ? row.status : 'failed';
      rows.push({
        id: row.id,
        caption: typeof row.caption === 'string' ? row.caption : '',
        previewUri: typeof row.previewUri === 'string' ? row.previewUri : '',
        buddyIds: Array.isArray(row.buddyIds) ? row.buddyIds.map((id) => String(id)) : [],
        buddyNames: Array.isArray(row.buddyNames) ? row.buddyNames.map((name) => String(name)) : [],
        allowSave: row.allowSave !== false,
        source: row.source === 'camera' ? 'camera' : 'library',
        gratitude: row.gratitude === true,
        onProfile: row.onProfile === true,
        createdAt: typeof row.createdAt === 'string' ? row.createdAt : new Date(0).toISOString(),
        status,
        autoRetries: typeof row.autoRetries === 'number' && Number.isFinite(row.autoRetries) ? row.autoRetries : 0,
        errorMessage: typeof row.errorMessage === 'string' ? row.errorMessage : undefined,
      });
    }
    return recoverPersistedPhotoSends(rows);
  } catch {
    return [];
  }
}

export function serializePhotoSends(items: readonly QueuedPhotoSend[]): string {
  return JSON.stringify(items.map((item) => ({
    id: item.id,
    caption: item.caption,
    previewUri: item.previewUri,
    buddyIds: item.buddyIds,
    buddyNames: item.buddyNames,
    allowSave: item.allowSave,
    source: item.source,
    gratitude: item.gratitude,
    onProfile: item.onProfile,
    createdAt: item.createdAt,
    status: item.status,
    autoRetries: item.autoRetries,
    errorMessage: item.errorMessage,
  })));
}

export function mergeSharedPhotoRows(
  server: readonly SharedPhotoCard[],
  queued: readonly QueuedPhotoSend[],
): SharedPhotoCard[] {
  const serverIds = new Set(server.map((row) => row.id));
  const extras: SharedPhotoCard[] = [];
  for (const item of queued) {
    if (serverIds.has(item.id)) continue;
    extras.push({
      id: item.id,
      mine: true,
      caption: item.caption,
      createdAt: item.createdAt,
      allowSave: item.allowSave,
      buddyNames: item.buddyNames.slice(),
      buddyIds: item.buddyIds.slice(),
      imageUrl: item.previewUri || null,
      sendStatus: item.status,
    });
  }
  return [...extras, ...server];
}

export function dropQueuedIfOnServer(
  items: readonly QueuedPhotoSend[],
  serverIds: ReadonlySet<string>,
): QueuedPhotoSend[] {
  return items.filter((item) => !serverIds.has(item.id));
}

export function visibleFailedPhotoToast(
  items: readonly QueuedPhotoSend[],
  options: { onSharedPhotosScreen: boolean; dismissedIds: readonly string[] },
): QueuedPhotoSend | null {
  if (options.onSharedPhotosScreen) return null;
  return items.find((item) => item.status === 'failed' && !options.dismissedIds.includes(item.id)) ?? null;
}

export type PhotoSendQueueDeps = {
  send: (item: QueuedPhotoSend, bytes: Uint8Array) => Promise<void>;
  bytesFor: (item: QueuedPhotoSend) => Promise<Uint8Array | null>;
  persist?: (items: QueuedPhotoSend[]) => void;
  now?: () => string;
};

export function createPhotoSendQueue(deps: PhotoSendQueueDeps) {
  let items: QueuedPhotoSend[] = [];
  const memoryBytes = new Map<string, Uint8Array>();
  const listeners = new Set<() => void>();
  let pumping = false;

  function emit() {
    deps.persist?.(items);
    for (const listener of listeners) listener();
  }

  function setItems(next: QueuedPhotoSend[]) {
    items = next;
    emit();
  }

  async function attempt(item: QueuedPhotoSend): Promise<'sent' | 'retry' | 'failed'> {
    const bytes = memoryBytes.get(item.id) ?? await deps.bytesFor(item);
    if (!bytes) {
      setItems(markPhotoSendFailed(items, item.id, PHOTO_SEND_MISSING_FILE));
      return 'failed';
    }
    memoryBytes.set(item.id, bytes);
    try {
      await deps.send(item, bytes);
      memoryBytes.delete(item.id);
      setItems(dropPhotoSend(items, item.id));
      return 'sent';
    } catch (error) {
      if (shouldAutoRetryPhotoSend(item, error)) {
        setItems(notePhotoSendAutoRetry(items, item.id));
        return 'retry';
      }
      const message = shownError(error, 'Could not send that photo.') || 'Could not send that photo.';
      setItems(markPhotoSendFailed(items, item.id, message));
      return 'failed';
    }
  }

  async function pump() {
    if (pumping) return;
    pumping = true;
    try {
      let next = items.find((item) => item.status === 'sending');
      while (next) {
        const pending = next;
        const outcome = await attempt(pending);
        if (outcome === 'retry') {
          const current = items.find((item) => item.id === pending.id);
          if (current && current.status === 'sending') {
            const second = await attempt(current);
            if (second === 'retry') {
              setItems(markPhotoSendFailed(items, current.id, 'Could not send that photo.'));
            }
          }
        }
        next = items.find((item) => item.status === 'sending');
      }
    } finally {
      pumping = false;
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getItems() {
      return items;
    },
    hydrate(rows: readonly QueuedPhotoSend[]) {
      items = recoverPersistedPhotoSends(rows);
      emit();
    },
    rememberBytes(id: string, bytes: Uint8Array) {
      memoryBytes.set(id, bytes);
    },
    forgetBytes(id: string) {
      memoryBytes.delete(id);
    },
    patchPreview(id: string, previewUri: string) {
      if (!items.some((item) => item.id === id && item.previewUri !== previewUri)) return;
      setItems(items.map((item) => (item.id === id ? { ...item, previewUri } : item)));
    },
    enqueue(draft: Omit<QueuedPhotoSend, 'status' | 'autoRetries' | 'errorMessage'> & { bytes: Uint8Array }) {
      memoryBytes.set(draft.id, draft.bytes);
      const { bytes: _bytes, ...row } = draft;
      void _bytes;
      setItems(enqueuePhotoSend(items, row));
      void pump();
    },
    retry(id: string) {
      const item = items.find((row) => row.id === id);
      if (!item) return;
      setItems(markPhotoSendRetrying(items, id));
      void pump();
    },
    remove(id: string) {
      memoryBytes.delete(id);
      setItems(dropPhotoSend(items, id));
    },
    dropPresent(serverIds: ReadonlySet<string>) {
      const next = dropQueuedIfOnServer(items, serverIds);
      if (next.length !== items.length) {
        for (const item of items) {
          if (serverIds.has(item.id)) memoryBytes.delete(item.id);
        }
        setItems(next);
      }
    },
    start() {
      void pump();
    },
  };
}

export type PhotoSendQueue = ReturnType<typeof createPhotoSendQueue>;
