import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
  },
}));

import { DemoRepository } from '@/data/demo-repository';
import { DEMO_PASSWORD } from '@/data/demo-seed';

import { isoDay } from './dates';
import type { GratitudeEntry } from './gratitude';
import { CHECK_IN_SAVED_FLASH } from './checkIns';
import {
  createComposerSave,
  gratitudeAddView,
  GRATITUDE_ADD,
  gratitudePhotoShareLabel,
  isStoredAlready,
  withSavedGratitudeEntry,
} from './gratitudeSave';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

describe('the composer saves its line once', () => {
  it('a photo pick and Add to the diary during the same slow save share one insert', async () => {
    const save = createComposerSave();
    const slow = deferred<string>();
    const insert = vi.fn(() => slow.promise);
    const photo = save.ensure(insert);
    const add = save.ensure(insert);
    slow.resolve('line-1');
    await expect(photo).resolves.toEqual({ id: 'line-1', created: true });
    await expect(add).resolves.toEqual({ id: 'line-1', created: false });
    expect(insert).toHaveBeenCalledTimes(1);
    expect(save.id()).toBe('line-1');
    await expect(save.ensure(insert)).resolves.toEqual({ id: 'line-1', created: false });
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it('a failed insert can be tried again, and a cleared composer starts a new line', async () => {
    const save = createComposerSave();
    await expect(save.ensure(() => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
    expect(save.id()).toBeNull();
    await expect(save.ensure(async () => 'line-2')).resolves.toEqual({ id: 'line-2', created: true });
    save.reset();
    expect(save.id()).toBeNull();
    await expect(save.ensure(async () => 'line-3')).resolves.toEqual({ id: 'line-3', created: true });
  });

  it('an insert that finishes after the composer was cleared does not attach to the next line', async () => {
    const save = createComposerSave();
    const slow = deferred<string>();
    const first = save.ensure(() => slow.promise);
    save.reset();
    slow.resolve('old');
    await first;
    expect(save.id()).toBeNull();
  });
});

const PHOTO_ID = '508b567e-0000-4000-8000-000000000001';

describe('photo retries and labels', () => {
  it('treats a file the first try already stored as stored', () => {
    expect(isStoredAlready({ statusCode: '409', message: 'Duplicate' })).toBe(true);
    expect(isStoredAlready({ message: 'The resource already exists' })).toBe(true);
    expect(isStoredAlready({ statusCode: 403, message: 'new row violates row-level security policy' })).toBe(false);
    expect(isStoredAlready(null)).toBe(false);
  });

  it('keeps a saved line on screen once, even when the reload missed it', () => {
    const entry = { id: 'a', body: 'x', category: null, isFavourite: false, entryDate: '2026-11-29', createdAt: '', updatedAt: '', photos: [] } as GratitudeEntry;
    expect(withSavedGratitudeEntry([], entry)).toEqual([entry]);
    expect(withSavedGratitudeEntry([entry], { ...entry, body: 'y' })).toEqual([entry]);
  });

  it('numbers the photo switches only when a line has more than one photo', () => {
    expect(gratitudePhotoShareLabel(0, 1)).toBe('Include photo');
    expect(gratitudePhotoShareLabel(0, 2)).toBe('Include photo 1');
    expect(gratitudePhotoShareLabel(1, 2)).toBe('Include photo 2');
  });

  it('a retry with the same photo id stores the photo once', async () => {
    const repo = new DemoRepository();
    await new Promise<void>((resolve) => {
      if (repo.getSnapshot().ready) return resolve();
      const stop = repo.subscribe(() => {
        if (!repo.getSnapshot().ready) return;
        stop();
        resolve();
      });
    });
    await repo.signIn('alex.hart@example.com', DEMO_PASSWORD);
    const id = await repo.addGratitudeEntry({ body: 'A 5k this morning', category: null, isFavourite: false, entryDate: isoDay(new Date()) });
    await repo.addGratitudePhoto(id, new Uint8Array([1, 2, 3]), PHOTO_ID);
    await repo.addGratitudePhoto(id, new Uint8Array([1, 2, 3]), PHOTO_ID);
    const entry = repo.getSnapshot().gratitude.find((item) => item.id === id);
    expect(entry?.photos.map((photo) => photo.id)).toEqual([PHOTO_ID]);
  });
});

describe('the diary screen and repository stay idempotent', () => {
  const diary = readFileSync('src/app/(main)/gratitude.tsx', 'utf8');
  const supabase = readFileSync('src/data/supabase-repository.ts', 'utf8');

  it('routes every composer save through the one shared insert', () => {
    expect(diary.match(/repo\.addGratitudeEntry\(/g)).toHaveLength(3);
    const add = diary.slice(diary.indexOf('async function addEntry()'), diary.indexOf('async function ensureComposerEntry()'));
    expect(add).toContain('if (adding.current || addView.hold) return;');
    expect(add).toContain('composerSave.current.ensure(');
    expect(add).toContain('if (!saved.created) await repo.updateGratitudeEntry(saved.id, fields);');
    expect(diary.slice(diary.indexOf('async function ensureComposerEntry()'))).toContain('composerSave.current.ensure(');
    expect(diary).not.toMatch(/repo\.getSnapshot\(\)\.gratitude\.some\(\(item\) => item\.id === (existing|known)\)/);
    expect(diary).toMatch(/label=\{addView\.label\}[\s\S]{0,200}disabled=\{pending \|\| addView\.hold\}/);
  });

  it('keeps the photo id on Try again and says the photo was not saved', () => {
    expect(diary).toContain('photoId: randomId()');
    expect(diary).toContain('repo.addGratitudePhoto(entryId, next.bytes, next.photoId)');
    expect(diary).toContain('Photo not saved.');
  });

  it('never fails a saved line or photo because the reload after it failed or lagged', () => {
    const entry = supabase.slice(supabase.indexOf('async addGratitudeEntry('), supabase.indexOf('private async refreshAfterSave('));
    expect(entry).toContain("await this.refreshAfterSave('gratitude line')");
    expect(entry).toContain('withSavedGratitudeEntry(');
    expect(entry).not.toContain('await this.refresh();');
    const photo = supabase.slice(supabase.indexOf('async addGratitudePhoto('), supabase.indexOf('async saveSharedPhotoToGratitude('));
    expect(photo).not.toContain("Could not add that photo.");
    expect(photo).toContain('isStoredAlready(');
    expect(photo).toContain('!isDuplicateWrite(inserted.error)');
    expect(photo).toContain("await this.refreshAfterSave('gratitude photo')");
  });
});

describe('Add to the diary goes green like the check-in', () => {
  const diary = readFileSync('src/app/(main)/gratitude.tsx', 'utf8');

  it('shows the check-in Saved tick in green after a save, and never on a failure', () => {
    expect(gratitudeAddView({ pending: false, flashed: false, failed: false })).toEqual({ label: GRATITUDE_ADD, success: false, hold: false });
    expect(gratitudeAddView({ pending: true, flashed: false, failed: false }).success).toBe(false);
    expect(gratitudeAddView({ pending: false, flashed: true, failed: false })).toEqual({ label: CHECK_IN_SAVED_FLASH, success: true, hold: true });
    expect(gratitudeAddView({ pending: false, flashed: true, failed: true }).success).toBe(false);
    expect(GRATITUDE_ADD).toBe('Add to the diary');
  });

  it('locks while saving, dismisses the keyboard, and keeps the error beside the button', () => {
    const add = diary.slice(diary.indexOf('async function addEntry()'), diary.indexOf('async function ensureComposerEntry()'));
    expect(add).toContain('if (adding.current || addView.hold) return;');
    expect(add).toContain('dismissKeyboard();');
    expect(add.indexOf('setAddFlashed(true)')).toBeGreaterThan(add.indexOf('clearComposer()'));
    expect(add).toContain('setAddFailed(true)');
    expect(add).not.toMatch(/scrollTo|scrollToTarget/);
    expect(diary).toMatch(/<ErrorNote>\{addError\}<\/ErrorNote>\s*<Button\s*label=\{addView\.label\}/);
    expect(diary).toContain('pendingLabel="Saving..."');
    expect(diary).toContain("tone={addView.success ? 'success' : 'primary'}");
  });

  it('shows Photo saved in the check-in green beside the photos it saved', () => {
    expect(diary).toContain('<SavedNote>Photo saved</SavedNote>');
    expect(diary).toContain('statsToneColors(theme.scheme).good');
  });
});
