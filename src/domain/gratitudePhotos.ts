import type { GratitudeEntry, GratitudePhoto } from '../../supabase/functions/_shared/gratitude.ts';

/** Private bucket. Objects live at {user_id}/{photo_id}.jpg. A community member can read one only after the owner shares that photo and its line. */
export const GRATITUDE_BUCKET = 'gratitude-photos';
export const GRATITUDE_PHOTO_LIMIT = 4;
export const GRATITUDE_MAX_BYTES = 2_097_152;
/** Signed links last an hour. Community viewers get one only for a photo the owner has switched on. */
export const GRATITUDE_SIGNED_URL_SECONDS = 3600;

const SHARED_GRATITUDE_PATH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/i;

/** A storage path that may be shown to a community member. Anything else is blank. */
export function sharedGratitudeStoragePath(value: unknown): string {
  if (typeof value !== 'string') return '';
  const path = value.trim();
  if (!path || path.includes('..') || path.includes('\\')) return '';
  return SHARED_GRATITUDE_PATH.test(path) ? path : '';
}

/** A preview the owner already has, or a signed https link. Other schemes are dropped. */
export function sharedGratitudePreviewUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const url = value.trim();
  if (!url || url.includes('..')) return null;
  if (url.startsWith('data:image/')) return url;
  if (url.startsWith('https://')) return url;
  return null;
}

/**
 * True when the diary row points at another file, such as a library photo.
 * A diary file of its own ends with /{photo id}.jpg.
 */
export function referencesLibraryFile(photo: { id: string; storagePath: string }): boolean {
  const path = photo.storagePath.trim();
  if (!path || path.includes('..') || !photo.id) return false;
  return !path.endsWith(`/${photo.id}.jpg`);
}

/** Owner folder only. The file name is the photo id. */
export function gratitudeStoragePath(userId: string, photoId: string): string {
  const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!id.test(userId) || !id.test(photoId)) throw new Error('Could not store that photo.');
  return `${userId}/${photoId}.jpg`;
}

/** Null when another photo still fits. Four is the limit for one line. */
export function gratitudePhotoLimitMessage(count: number): string | null {
  if (count >= GRATITUDE_PHOTO_LIMIT) return 'Four photos is the limit for one line.';
  return null;
}

/**
 * The edit sheet is a modal. iOS will not present the camera or the photo
 * library on top of one, so the sheet has to close before the picker opens.
 */
export function dismissSheetBeforePhotoPicker(platform: string): boolean {
  return platform === 'ios' || platform === 'android';
}

/** How long to wait after closing the sheet, so the picker can present. */
export function photoPickerSheetDelay(platform: string): number {
  if (platform === 'ios') return 500;
  if (platform === 'android') return 300;
  return 0;
}

export function gratitudePhotosFromRows(rows: unknown): GratitudePhoto[] {
  if (!Array.isArray(rows)) return [];
  const photos: GratitudePhoto[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const id = record.id == null ? '' : String(record.id);
    const entryId = record.entry_id == null ? '' : String(record.entry_id);
    const storagePath = typeof record.storage_path === 'string' ? record.storage_path : '';
    if (!id || !entryId || !storagePath || storagePath.includes('..')) continue;
    photos.push({
      id,
      entryId,
      storagePath,
      createdAt: String(record.created_at ?? ''),
      previewUrl: null,
      caption: typeof record.caption === 'string' ? record.caption : '',
      libraryPhotoId: typeof record.library_photo_id === 'string' ? record.library_photo_id : null,
    });
  }
  return photos;
}

/** Attaches owner photos. A photo whose line is missing is dropped. */
export function withGratitudePhotos(entries: readonly GratitudeEntry[], photos: readonly GratitudePhoto[]): GratitudeEntry[] {
  const byEntry = new Map<string, GratitudePhoto[]>();
  for (const photo of photos) {
    const list = byEntry.get(photo.entryId) ?? [];
    list.push(photo);
    byEntry.set(photo.entryId, list);
  }
  return entries.map((entry) => ({
    ...entry,
    photos: (byEntry.get(entry.id) ?? []).sort(byPhotoOrder),
  }));
}

function byPhotoOrder(a: GratitudePhoto, b: GratitudePhoto): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : 1;
}
