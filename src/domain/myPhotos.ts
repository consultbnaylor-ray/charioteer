import { progressPhotoLabel } from './progressPhotos';
import { sortProfilePhotos } from './profilePhotos';
import { toggleShareId, type ProfileSharing } from './profileSharing';

/** One line above the grid. */
export const MY_PHOTOS_LINE = 'Tick a photo to show it on your public profile.';

/** You card. The words name the screen it opens. */
export const MY_PHOTOS_LINK = 'My photos & sharing ›';

export const SHARED_ON_PROFILE = 'Shared on profile';

export const MY_PHOTOS_SAVE_ERROR = 'Could not update that photo.';

/**
 * Photos that can appear on the public profile.
 *
 * - Progress and Before/Now photos are the Shared photos timeline. `visibility`
 *   `community` shows one. Share Whole Section on Progress photos sets every
 *   photo the same way, so one untick makes that switch "Some shared".
 * - Profile picture, gallery, and a quick-share "on your public profile" photo
 *   are profile photos. They start shared. An id in `hiddenProfilePhotoIds`
 *   drops that photo from the profile and from the signed-URL function.
 *   There is no section switch for them.
 * - A gratitude photo uses `gratitudePhotoIds`, the same tick as Share on profile
 *   under the diary. Share Whole Section turns every diary photo on or off
 *   together. The photo is drawn only under a shared line, so turning a photo
 *   on also shares that line. Turning it off hides the photo and leaves the line.
 *
 * Left out on purpose: vision images never leave the device (a caption can),
 * today's meal photos follow Share today's meals, and goal or buddy photos
 * are not on the public profile.
 */
export type MyPhotoKind = 'progress' | 'profile' | 'gratitude';

export type MyPhoto = {
  id: string;
  kind: MyPhotoKind;
  /** Gratitude line this photo sits on. Null for the other kinds. */
  entryId: string | null;
  label: string;
  caption: string;
  previewUrl: string | null;
  shared: boolean;
  /** Progress photos are sobriety context. The first share still asks. */
  sensitive: boolean;
};

export function listMyPhotos(input: {
  progressPhotos: readonly { id: string; caption: string; takenOn: string; monthIndex: number; visibility: string; previewUrl: string | null }[];
  profilePhotos: readonly { id: string; role: string; caption: string; position: number; createdAt?: string; previewUrl: string | null }[];
  gratitude: readonly { id: string; photos: readonly { id: string; caption: string; previewUrl: string | null }[] }[];
  sharing: Pick<ProfileSharing, 'hiddenProfilePhotoIds' | 'gratitudePhotoIds'>;
}): MyPhoto[] {
  const hidden = new Set(input.sharing.hiddenProfilePhotoIds);
  const gratitudeOn = new Set(input.sharing.gratitudePhotoIds);
  const progress = [...input.progressPhotos]
    .sort((a, b) => a.monthIndex - b.monthIndex || a.takenOn.localeCompare(b.takenOn))
    .map((photo): MyPhoto => ({
      id: photo.id,
      kind: 'progress',
      entryId: null,
      label: progressPhotoLabel(photo.monthIndex, photo.takenOn),
      caption: photo.caption.trim(),
      previewUrl: photo.previewUrl,
      shared: photo.visibility === 'community',
      sensitive: true,
    }));
  const profile = sortProfilePhotos(input.profilePhotos).map((photo): MyPhoto => ({
    id: photo.id,
    kind: 'profile',
    entryId: null,
    label: photo.role === 'avatar' ? 'Profile picture' : 'Gallery photo',
    caption: photo.caption.trim(),
    previewUrl: photo.previewUrl,
    shared: !hidden.has(photo.id),
    sensitive: false,
  }));
  const gratitude = input.gratitude.flatMap((entry) => entry.photos.map((photo): MyPhoto => ({
    id: photo.id,
    kind: 'gratitude',
    entryId: entry.id,
    label: 'Gratitude photo',
    caption: photo.caption.trim(),
    previewUrl: photo.previewUrl,
    shared: gratitudeOn.has(photo.id),
    sensitive: false,
  })));
  return [...progress, ...profile, ...gratitude];
}

/** Hides or shows one profile photo. Other share flags stay as they are. */
export function setProfilePhotoShared(sharing: ProfileSharing, id: string, shared: boolean): ProfileSharing {
  const hidden = shared
    ? sharing.hiddenProfilePhotoIds.filter((item) => item !== id)
    : sharing.hiddenProfilePhotoIds.includes(id)
      ? sharing.hiddenProfilePhotoIds
      : [...sharing.hiddenProfilePhotoIds, id];
  if (hidden === sharing.hiddenProfilePhotoIds) return sharing;
  return { ...sharing, hiddenProfilePhotoIds: hidden };
}

/**
 * The diary photo tick. Turning it on also shares the line, because the
 * profile only draws the photo under a shared line. Turning it off hides
 * the photo and leaves the line.
 */
export function setGratitudePhotoShared(
  sharing: ProfileSharing,
  entryId: string,
  photoId: string,
  shared: boolean,
): ProfileSharing {
  let next = toggleShareId(sharing, 'gratitudePhotoIds', photoId, shared);
  if (shared) next = toggleShareId(next, 'gratitudeIds', entryId, true);
  return next;
}
