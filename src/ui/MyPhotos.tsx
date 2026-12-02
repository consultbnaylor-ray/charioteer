import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useRepository, useSnapshot } from '@/data';
import { shownError } from '@/domain/errors';
import {
  listMyPhotos,
  MY_PHOTOS_LINE,
  MY_PHOTOS_SAVE_ERROR,
  setGratitudePhotoShared,
  setProfilePhotoShared,
  SHARED_ON_PROFILE,
  type MyPhoto,
} from '@/domain/myPhotos';
import { sensitiveShareConfirm } from '@/domain/profileSharing';
import { OwnerPhoto } from '@/ui/OwnerPhoto';
import { useAppTheme } from '@/ui/theme';
import { QuietNote, T } from '@/ui/ui';

/**
 * Every photo that can show on the public profile, with one tick each.
 * The tick writes the same flag as the section switch for that photo, then
 * returns. A failed write puts the tick back and leaves a short note.
 */
export function MyPhotos() {
  const snap = useSnapshot();
  const repo = useRepository();
  const theme = useAppTheme();
  const [askId, setAskId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const photos = listMyPhotos({
    progressPhotos: snap.progressPhotos,
    profilePhotos: snap.profilePhotos ?? [],
    gratitude: snap.gratitude,
    sharing: snap.sharing,
  });

  async function toggle(photo: MyPhoto) {
    const nextOn = !photo.shared;
    setError(null);
    if (photo.sensitive && nextOn && !repo.getSnapshot().sharing.sensitiveConsentAt) {
      if (askId !== photo.id) {
        setAskId(photo.id);
        return;
      }
    }
    setAskId(null);
    try {
      if (photo.kind === 'progress') {
        const current = repo.getSnapshot();
        if (nextOn && !current.sharing.sensitiveConsentAt) {
          await repo.setProfileSharing({ ...current.sharing, sensitiveConsentAt: new Date().toISOString() });
        }
        await repo.setProgressPhotoVisibility([photo.id], nextOn ? 'community' : 'private');
        return;
      }
      if (photo.kind === 'profile') {
        const current = repo.getSnapshot();
        await repo.setProfileSharing(setProfilePhotoShared(current.sharing, photo.id, nextOn));
        return;
      }
      if (!photo.entryId) return;
      const current = repo.getSnapshot();
      await repo.setProfileSharing(setGratitudePhotoShared(current.sharing, photo.entryId, photo.id, nextOn));
    } catch (err) {
      setError(shownError(err, MY_PHOTOS_SAVE_ERROR));
    }
  }

  return (
    <View style={{ gap: 12, alignSelf: 'stretch' }}>
      <T>{MY_PHOTOS_LINE}</T>
      {photos.length === 0 ? <T variant="muted">No photos yet.</T> : null}
      {photos.map((photo) => (
        <View key={`${photo.kind}:${photo.id}`} style={{ gap: 6, alignSelf: 'stretch' }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', alignSelf: 'stretch' }}>
            <View style={{ width: 72, height: 72, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.colors.sunken }}>
              <OwnerPhoto
                uri={photo.previewUrl}
                photoId={photo.kind === 'progress' ? photo.id : undefined}
                signWhenMissing={photo.kind === 'progress'}
                style={{ width: 72, height: 72 }}
                contentFit="cover"
                accessibilityLabel={photo.label}
              />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T>{photo.label}</T>
              {photo.caption ? <T variant="muted" numberOfLines={2}>{photo.caption}</T> : null}
            </View>
          </View>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={`${SHARED_ON_PROFILE}. ${photo.label}`}
            accessibilityState={{ checked: photo.shared }}
            aria-checked={photo.shared}
            onPress={() => void toggle(photo)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, alignSelf: 'stretch' }}
          >
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 6,
                borderWidth: 2,
                borderColor: theme.colors.ink,
                backgroundColor: photo.shared ? theme.colors.ink : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {photo.shared ? <T style={{ color: theme.colors.bg, fontSize: 16, lineHeight: 20 }}>✓</T> : null}
            </View>
            <T>{SHARED_ON_PROFILE}</T>
          </Pressable>
          {askId === photo.id && !photo.shared ? <T>{sensitiveShareConfirm('This progress photo')}</T> : null}
        </View>
      ))}
      <QuietNote>{error}</QuietNote>
    </View>
  );
}
