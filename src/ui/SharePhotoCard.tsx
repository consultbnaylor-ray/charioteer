import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Switch, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useRouter } from 'expo-router';

import { useSnapshot } from '@/data';
import { connectionOtherId, memberDisplayName } from '@/domain/connections';
import { shownError } from '@/domain/errors';
import type { CropRect } from '@/domain/photoCrop';
import { communitySharingOn } from '@/domain/profileSharing';
import {
  ALLOW_SAVE_LABEL,
  ALSO_ON_PUBLIC_PROFILE,
  AUTO_SAVE_LABEL,
  GRATITUDE_DIARY_TICK,
  GRATITUDE_ONLY_LABEL,
  LIBRARY_PRIVATE_LINE,
  ONLY_CHOSEN_NOTE,
  PUBLIC_PROFILE_CLOSED,
  PUBLIC_PROFILE_MEANS,
  PUBLIC_PROFILE_TURN_ON,
  SCREENSHOT_NOTE,
  SENDER_SAVE_NOTE,
  SHARE_PHOTO_SHEET_TITLE,
  SHARED_PHOTOS_LABEL,
  buddyPhotoCaption,
  sharePhotoButtonLabel,
  toggleBuddyId,
  type PhotoSource,
} from '@/domain/sharedPhotos';
import { encodeProfileCrop, pickProfilePhoto } from '@/ui/prepareProgressPhoto';
import { PhotoCropper } from '@/ui/PhotoCropper';
import { usePhotoSendQueue } from '@/ui/PhotoSendQueue';
import { CAMERA_INK, HEADER_CAMERA_GLYPH, headerCameraTap } from '@/ui/headerCamera';
import { MoreInfo } from '@/ui/MoreInfo';
import { cardAccent } from '@/ui/statsPalette';
import { useAppTheme } from '@/ui/theme';
import { Button, Card, ErrorNote, Field, T } from '@/ui/ui';

const AUTO_SAVE_KEY = 'charioteer.sharedPhotos.autoSaveMine';

function acceptedBuddies(snap: ReturnType<typeof useSnapshot>, me: string) {
  return snap.connections
    .filter((row) => row.status === 'accepted' && (row.requesterId === me || row.addresseeId === me))
    .map((row) => {
      const id = connectionOtherId(row, me);
      return { id, name: memberDisplayName(id, snap.directory, snap.connectionCards) };
    });
}

export { HEADER_CAMERA_GLYPH, headerCameraTap };

function CameraMark({ color, height }: { color: string; height: number }) {
  const width = height * (CAMERA_INK.width / CAMERA_INK.height);
  return (
    <Svg
      width={width}
      height={height}
      viewBox={`${CAMERA_INK.x} ${CAMERA_INK.y} ${CAMERA_INK.width} ${CAMERA_INK.height}`}
      fill="none"
      accessibilityElementsHidden
    >
      <Path d="M4 8.2h3.1l1.3-2h7.2l1.3 2H20v10.2H4V8.2z" stroke={color} strokeWidth={1.35} strokeLinejoin="round" />
      <Circle cx={12} cy={13} r={2.7} stroke={color} strokeWidth={1.35} />
    </Svg>
  );
}

/** Header control on every signed-in screen. Opens the same share flow. */
export function HeaderShareButton() {
  const theme = useAppTheme();
  const [open, setOpen] = useState(false);
  const glyph = HEADER_CAMERA_GLYPH * theme.scale;
  const tap = headerCameraTap(theme.scale);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={SHARE_PHOTO_SHEET_TITLE}
        onPress={() => setOpen(true)}
        style={{ width: tap, height: tap, alignItems: 'center', justifyContent: 'center' }}
      >
        <CameraMark color={theme.colors.ink} height={glyph} />
      </Pressable>
      <SharePhotoSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function SharePhotoSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const theme = useAppTheme();
  const { height } = useWindowDimensions();
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" style={{ flex: 1 }} onPress={onClose} />
        <View style={{ backgroundColor: theme.colors.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: Math.round(height * 0.92), padding: 16, gap: 8 }}>
          <T variant="title">{SHARE_PHOTO_SHEET_TITLE}</T>
          {open ? <SharePhotoComposer onClose={onClose} maxHeight={Math.round(height * 0.72)} /> : null}
        </View>
      </View>
    </Modal>
  );
}

/** Card on the Buddies list. The composer is this child, so the closed card does not name the diary. */
export function SharePhotoCard() {
  const theme = useAppTheme();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <Card style={{ borderColor: cardAccent(theme.scheme), alignSelf: 'stretch', width: '100%' }}>
      <T style={{ fontFamily: theme.font.bodyStrong, fontSize: 16, lineHeight: 22 }}>Share a photo</T>
      <T>{ONLY_CHOSEN_NOTE}</T>
      <T>{SCREENSHOT_NOTE}</T>
      <MoreInfo about="saving a shared photo">
        <T>{SENDER_SAVE_NOTE}</T>
      </MoreInfo>
      <Button label="Share a photo" accessibilityLabel="Share a photo" onPress={() => setOpen(true)} />
      <Button label={SHARED_PHOTOS_LABEL} tone="quiet" onPress={() => router.push('/shared-photos' as never)} />
      {open ? <SharePhotoComposer onClose={() => setOpen(false)} maxHeight={520} /> : null}
    </Card>
  );
}

function SharePhotoComposer({ onClose, maxHeight }: { onClose: () => void; maxHeight?: number }) {
  const theme = useAppTheme();
  const router = useRouter();
  const { enqueue: enqueueSharedPhoto } = usePhotoSendQueue();
  const snap = useSnapshot();
  const me = snap.profile?.id ?? '';
  const buddies = acceptedBuddies(snap, me);
  const [picked, setPicked] = useState<{ uri: string; width: number; height: number } | null>(null);
  const [shot, setShot] = useState<PhotoSource>('library');
  const [prepared, setPrepared] = useState<{ bytes: Uint8Array; previewUri: string; source: PhotoSource } | null>(null);
  const [caption, setCaption] = useState('');
  const [diary, setDiary] = useState(false);
  const [onProfile, setOnProfile] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [allowSave, setAllowSave] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selected = chosen;
  const communityOn = communitySharingOn(snap.profile);
  const buttonLabel = sharePhotoButtonLabel(selected.length, diary, onProfile);

  async function pick(source: PhotoSource) {
    setError(null);
    setShot(source);
    setPending(true);
    try {
      const image = await pickProfilePhoto(source);
      if (image) setPicked(image);
    } catch (caught) {
      setError(shownError(caught, 'Could not use that photo.'));
    } finally {
      setPending(false);
    }
  }

  async function useCrop(crop: CropRect) {
    if (!picked) return;
    setPending(true);
    setError(null);
    try {
      const encoded = await encodeProfileCrop(picked.uri, picked.width, picked.height, crop);
      setPrepared({ ...encoded, source: shot });
      setPicked(null);
    } catch (caught) {
      setError(shownError(caught, 'Could not use that photo.'));
    } finally {
      setPending(false);
    }
  }

  async function submit() {
    if (!prepared) return;
    if (diary && !caption.trim()) {
      setError('Write a line first.');
      return;
    }
    if (onProfile && !communityOn) {
      setError(PUBLIC_PROFILE_CLOSED);
      return;
    }
    setError(null);
    try {
      enqueueSharedPhoto({
        caption: buddyPhotoCaption(caption),
        bytes: prepared.bytes,
        previewUri: prepared.previewUri,
        buddyIds: selected,
        buddyNames: buddies.filter((buddy) => selected.includes(buddy.id)).map((buddy) => buddy.name),
        allowSave,
        source: prepared.source,
        gratitude: diary,
        onProfile,
      });
    } catch (caught) {
      setError(shownError(caught, 'Could not send that photo.'));
      return;
    }
    onClose();
  }

  return (
    <ScrollView style={{ flexGrow: 0, maxHeight }} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}>
      {buddies.length === 0 ? (
        <T variant="muted">No accepted buddies yet. You can still save this photo to Gratitude, or show it on your public profile.</T>
      ) : null}
      {prepared ? null : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button label="Take photo" tone="quiet" pending={pending} onPress={() => void pick('camera')} /></View>
          <View style={{ flex: 1 }}><Button label="Choose photo" tone="quiet" pending={pending} onPress={() => void pick('library')} /></View>
        </View>
      )}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={GRATITUDE_DIARY_TICK}
        accessibilityState={{ checked: diary }}
        onPress={() => setDiary((value) => !value)}
        style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'stretch', borderWidth: 1, borderColor: theme.colors.ink, borderRadius: 8, paddingHorizontal: 12 }}
      >
        <T style={{ fontFamily: theme.font.bodyStrong }}>{diary ? '✓' : '○'} {GRATITUDE_DIARY_TICK}</T>
      </Pressable>
      {communityOn ? (
        <View style={{ gap: 8, alignSelf: 'stretch' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <T style={{ flex: 1 }}>{ALSO_ON_PUBLIC_PROFILE}</T>
            <Switch
              accessibilityLabel={ALSO_ON_PUBLIC_PROFILE}
              value={onProfile}
              onValueChange={setOnProfile}
            />
          </View>
          <MoreInfo about="showing a photo on your public profile">
            <T variant="muted">{PUBLIC_PROFILE_MEANS}</T>
          </MoreInfo>
        </View>
      ) : (
        <View style={{ gap: 8, alignSelf: 'stretch' }}>
          <T variant="muted">{PUBLIC_PROFILE_CLOSED}</T>
          <MoreInfo about="showing a photo on your public profile">
            <T variant="muted">{PUBLIC_PROFILE_MEANS}</T>
          </MoreInfo>
          <Button
            label={PUBLIC_PROFILE_TURN_ON}
            tone="quiet"
            onPress={() => {
              onClose();
              router.push('/public-profile' as never);
            }}
          />
        </View>
      )}
      {prepared ? (
        <>
          <Field label="Caption" value={caption} onChangeText={setCaption} maxLength={140} hint="Optional, unless you save to Gratitude. 140 characters." />
          <T>{LIBRARY_PRIVATE_LINE}</T>
          {buddies.map((buddy) => {
            const on = selected.includes(buddy.id);
            return (
              <Pressable
                key={buddy.id}
                accessibilityRole="checkbox"
                accessibilityLabel={buddy.name}
                accessibilityState={{ checked: on }}
                onPress={() => setChosen((current) => toggleBuddyId(current, buddy.id))}
                style={{ minHeight: 56, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12 }}
              >
                <TickBox on={on} />
                <T style={{ flex: 1, fontSize: 18, lineHeight: 24 }}>{buddy.name}</T>
              </Pressable>
            );
          })}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={GRATITUDE_ONLY_LABEL}
            onPress={() => { setChosen([]); setDiary(true); }}
            style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'stretch' }}
          >
            <T>{selected.length === 0 && diary ? '✓' : '○'} {GRATITUDE_ONLY_LABEL}</T>
          </Pressable>
          {buddies.length === 0 ? (
            <Button label="People" tone="quiet" onPress={() => { onClose(); router.push('/people' as never); }} />
          ) : null}
          {selected.length > 0 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch' }}>
              <T style={{ flex: 1 }}>{ALLOW_SAVE_LABEL}</T>
              <Switch accessibilityLabel={ALLOW_SAVE_LABEL} value={allowSave} onValueChange={setAllowSave} />
            </View>
          ) : null}
          <Button label={buttonLabel} onPress={() => void submit()} />
        </>
      ) : null}
      <ErrorNote>{error}</ErrorNote>
      <Button label="Close" tone="quiet" onPress={onClose} />
      {picked ? (
        <PhotoCropper
          image={picked}
          role="gallery"
          pending={pending}
          error={error}
          onCancel={() => setPicked(null)}
          onUse={(crop) => void useCrop(crop)}
        />
      ) : null}
    </ScrollView>
  );
}

function TickBox({ on }: { on: boolean }) {
  const theme = useAppTheme();
  return (
    <View
      style={{
        width: 32,
        height: 32,
        borderRadius: 8,
        borderWidth: 2,
        borderColor: theme.colors.ink,
        backgroundColor: on ? theme.colors.ink : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {on ? <T style={{ color: theme.colors.bg, fontSize: 18, lineHeight: 22 }}>✓</T> : null}
    </View>
  );
}

export function AutoSaveSwitch() {
  const [on, setOn] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void AsyncStorage.getItem(AUTO_SAVE_KEY).then((value) => {
      setOn(value === '1');
      setReady(true);
    });
  }, []);
  return (
    <View style={{ gap: 8, alignSelf: 'stretch' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <T style={{ flex: 1 }}>{AUTO_SAVE_LABEL}</T>
        <Switch
          accessibilityLabel={AUTO_SAVE_LABEL}
          value={on}
          disabled={!ready || Platform.OS === 'web'}
          onValueChange={(value) => {
            setOn(value);
            void AsyncStorage.setItem(AUTO_SAVE_KEY, value ? '1' : '0');
          }}
        />
      </View>
      <MoreInfo about="saving photos you share">
        <T variant="muted">This starts off. It applies only to photos you send. A photo you receive is never saved on its own.</T>
      </MoreInfo>
      {Platform.OS === 'web' ? <T variant="muted">Saving to the photo library is available on the phone.</T> : null}
    </View>
  );
}
