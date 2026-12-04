import { Image } from 'expo-image';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, Switch, View } from 'react-native';

import { useRepository, useSnapshot } from '@/data';
import { connectionOtherId, memberDisplayName } from '@/domain/connections';
import { shownError } from '@/domain/errors';
import {
  PHOTO_SEND_FAILED_LINE,
  PHOTO_SEND_REMOVE_LABEL,
  PHOTO_SEND_RETRY_LABEL,
  mergeSharedPhotoRows,
} from '@/domain/buddyPhotoSend';
import {
  ALLOW_SAVE_LABEL,
  SAVED_TO_GRATITUDE,
  SAVED_TO_LIBRARY,
  SCREENSHOT_NOTE,
  SENDER_SAVE_NOTE,
  UNSHARE_KEPT_COPIES,
  buddyMaySave,
  filterSharedPhotos,
  libraryAudienceLine,
  sharedPhotoWhen,
  splitSharedPhotos,
  toggleBuddyId,
  type SharedPhotoCard,
} from '@/domain/sharedPhotos';
import { saveJpegToLibrary } from '@/ui/saveSharedPhoto';
import { usePhotoSendQueue } from '@/ui/PhotoSendQueue';
import { MoreInfo } from '@/ui/MoreInfo';
import { useAppTheme } from '@/ui/theme';
import { AutoSaveSwitch } from '@/ui/SharePhotoCard';
import { Button, Card, ErrorNote, T } from '@/ui/ui';

type ShareDraft = { buddyIds: string[]; allowSave: boolean };

function acceptedBuddies(snap: ReturnType<typeof useSnapshot>, me: string) {
  return snap.connections
    .filter((row) => row.status === 'accepted' && (row.requesterId === me || row.addresseeId === me))
    .map((row) => {
      const id = connectionOtherId(row, me);
      return { id, name: memberDisplayName(id, snap.directory, snap.connectionCards) };
    });
}

export function SharedPhotos() {
  const theme = useAppTheme();
  const repo = useRepository();
  const snap = useSnapshot();
  const me = snap.profile?.id ?? '';
  const buddies = acceptedBuddies(snap, me);
  const queue = usePhotoSendQueue();
  const [rows, setRows] = useState<SharedPhotoCard[]>([]);
  const [buddy, setBuddy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, ShareDraft>>({});
  const [sharingId, setSharingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(await repo.listSharedPhotos());
    } catch (caught) {
      setError(shownError(caught, 'Could not load shared photos.'));
    }
  }, [repo]);

  const queueState = queue.items.map((item) => `${item.id}:${item.status}`).join('|');

  useEffect(() => {
    void load();
  }, [load, queueState]);

  const visible = mergeSharedPhotoRows(rows, queue.items);
  const names = [...new Set(visible.flatMap((row) => row.buddyNames))].sort((left, right) => left.localeCompare(right));
  const filtered = filterSharedPhotos(visible, buddy);
  const split = splitSharedPhotos(filtered);

  function draftFor(photo: SharedPhotoCard): ShareDraft {
    return drafts[photo.id] ?? {
      buddyIds: [...(photo.buddyIds ?? [])],
      allowSave: photo.allowSave !== false,
    };
  }

  function namesFor(photo: SharedPhotoCard, ids: readonly string[]): string[] {
    return ids.map((id) => {
      const known = buddies.find((person) => person.id === id);
      if (known) return known.name;
      const index = (photo.buddyIds ?? []).indexOf(id);
      return index >= 0 ? photo.buddyNames[index] ?? 'Buddy' : 'Buddy';
    });
  }

  async function commitShares(photo: SharedPhotoCard, next: ShareDraft, previous: ShareDraft) {
    setDrafts((current) => ({ ...current, [photo.id]: next }));
    setError(null);
    try {
      await repo.setBuddyPhotoShares(photo.id, next.buddyIds, next.allowSave);
      const removed = previous.buddyIds.filter((id) => !next.buddyIds.includes(id));
      if (removed.length > 0 && previous.allowSave) setNote(UNSHARE_KEPT_COPIES);
      await load();
      setDrafts((current) => {
        const rest = { ...current };
        delete rest[photo.id];
        return rest;
      });
    } catch (caught) {
      setDrafts((current) => ({ ...current, [photo.id]: previous }));
      setError(shownError(caught, 'Could not update that photo.'));
    }
  }

  async function act(id: string, run: () => Promise<void>) {
    setPending(id);
    setError(null);
    setNote(null);
    try {
      await run();
      await load();
    } catch (caught) {
      setError(shownError(caught, 'Could not update that photo.'));
    } finally {
      setPending(null);
    }
  }

  async function saveToGratitude(photo: SharedPhotoCard) {
    if (photo.mine) {
      await repo.linkLibraryPhotoToGratitude({
        libraryPhotoId: photo.id,
        caption: photo.caption,
        previewUri: photo.imageUrl,
      });
      setNote(SAVED_TO_GRATITUDE);
      return;
    }
    if (!photo.imageUrl) {
      setNote('This sample photo is not a file on this phone.');
      return;
    }
    const response = await fetch(photo.imageUrl);
    if (!response.ok) throw new Error('Could not read that photo.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    await repo.saveSharedPhotoToGratitude({ caption: photo.caption, bytes });
    setNote(SAVED_TO_GRATITUDE);
  }

  async function save(photo: SharedPhotoCard) {
    if (!photo.imageUrl) {
      setNote('This sample photo is not a file on this phone.');
      return;
    }
    const result = await saveJpegToLibrary(photo.imageUrl);
    if (result === 'unavailable') setNote('Saving to the photo library is available on the phone.');
    else if (result === 'denied') setNote('Photo library save was not allowed.');
    else setNote(SAVED_TO_LIBRARY);
  }

  function group(title: string, photos: SharedPhotoCard[]) {
    return (
      <View style={{ gap: 8, alignSelf: 'stretch', width: '100%' }}>
        <T style={{ fontFamily: theme.font.bodyStrong, fontSize: 16, lineHeight: 22 }}>{title}</T>
        {photos.length === 0 ? <T variant="muted">None yet.</T> : null}
        {photos.map((photo) => {
          const draft = draftFor(photo);
          const audience = libraryAudienceLine(photo.mine ? namesFor(photo, draft.buddyIds) : photo.buddyNames);
          const open = sharingId === photo.id;
          return (
            <Card key={photo.id} style={{ alignSelf: 'stretch', width: '100%' }}>
              <SharedPhotoPicture uri={photo.imageUrl} label={photo.caption || `Photo from ${photo.buddyNames[0] ?? 'a buddy'}`} />
              <T>{photo.caption || (photo.mine ? 'Photo you sent' : `Photo from ${photo.buddyNames[0] ?? 'a buddy'}`)}</T>
              <T variant="muted">{sharedPhotoWhen(photo.createdAt)}</T>
              <T>{photo.mine ? audience : `From ${photo.buddyNames[0] ?? 'a buddy'}`}</T>
              {photo.sendStatus === 'failed' ? (
                <View style={{ gap: 8, alignSelf: 'stretch' }}>
                  <T style={{ fontFamily: theme.font.bodyStrong }}>{PHOTO_SEND_FAILED_LINE}</T>
                  <Button label={PHOTO_SEND_RETRY_LABEL} onPress={() => queue.retry(photo.id)} />
                  <Button label={PHOTO_SEND_REMOVE_LABEL} tone="quiet" onPress={() => queue.remove(photo.id)} />
                </View>
              ) : photo.sendStatus === 'sending' ? null : photo.mine ? (
                <View style={{ gap: 8, alignSelf: 'stretch', width: '100%' }}>
                  <Button label="Share" onPress={() => setSharingId(open ? null : photo.id)} />
                  <Button
                    label="Unshare"
                    tone="quiet"
                    onPress={() => {
                      void commitShares(photo, { buddyIds: [], allowSave: draft.allowSave }, draft);
                    }}
                  />
                  {open ? (
                    <View style={{ gap: 4, alignSelf: 'stretch', width: '100%' }}>
                      {buddies.map((person) => {
                        const on = draft.buddyIds.includes(person.id);
                        return (
                          <Pressable
                            key={person.id}
                            accessibilityRole="checkbox"
                            accessibilityLabel={person.name}
                            accessibilityState={{ checked: on }}
                            onPress={() => {
                              const buddyIds = toggleBuddyId(draft.buddyIds, person.id);
                              void commitShares(photo, { buddyIds, allowSave: draft.allowSave }, draft);
                            }}
                            style={{ minHeight: 56, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12 }}
                          >
                            <TickBox on={on} />
                            <T style={{ flex: 1, fontSize: 18, lineHeight: 24 }}>{person.name}</T>
                          </Pressable>
                        );
                      })}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch', minHeight: 44 }}>
                        <T style={{ flex: 1 }}>{ALLOW_SAVE_LABEL}</T>
                        <Switch
                          accessibilityLabel={ALLOW_SAVE_LABEL}
                          value={draft.allowSave}
                          onValueChange={(allowSave) => {
                            void commitShares(photo, { buddyIds: draft.buddyIds, allowSave }, draft);
                          }}
                        />
                      </View>
                    </View>
                  ) : null}
                  <Button label="Delete" tone="quiet" pending={pending === photo.id} onPress={() => void act(photo.id, () => repo.deleteSharedPhoto(photo.id))} />
                </View>
              ) : (
                <View style={{ gap: 8, alignSelf: 'stretch' }}>
                  <Button label="Hide" tone="quiet" pending={pending === photo.id} onPress={() => void act(photo.id, () => repo.hideSharedPhoto(photo.id))} />
                  <Button label="Report" tone="quiet" pending={pending === `report-${photo.id}`} onPress={() => void act(`report-${photo.id}`, () => repo.reportSharedPhoto(photo.id, 'Shared photo'))} />
                </View>
              )}
              {photo.sendStatus ? null : photo.mine || buddyMaySave(photo) ? <Button label="Save to Photos" tone="quiet" onPress={() => void save(photo)} /> : <T variant="muted">The sender did not allow Save to Photos.</T>}
              {photo.sendStatus ? null : <Button label="Save to Gratitude" tone="quiet" pending={pending === `gratitude-${photo.id}`} onPress={() => void act(`gratitude-${photo.id}`, () => saveToGratitude(photo))} />}
            </Card>
          );
        })}
      </View>
    );
  }

  return (
    <View style={{ gap: 12, alignSelf: 'stretch', width: '100%' }}>
      <T>{SCREENSHOT_NOTE}</T>
      <MoreInfo about="saving a shared photo">
        <T>{SENDER_SAVE_NOTE}</T>
      </MoreInfo>
      {Platform.OS === 'web' ? <T variant="muted">Saving to the photo library is available on the phone.</T> : null}
      <AutoSaveSwitch />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignSelf: 'stretch' }}>
        <Filter label="All" selected={buddy == null} onPress={() => setBuddy(null)} />
        {names.map((name) => <Filter key={name} label={name} selected={buddy === name} onPress={() => setBuddy(name)} />)}
      </View>
      <ErrorNote>{error}</ErrorNote>
      {note ? <T>{note}</T> : null}
      {group('Sent', split.sent)}
      {group('Received', split.received)}
    </View>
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

/** A failed or missing link stays a short line. It does not leave a tall empty box. */
function SharedPhotoPicture({ uri, label }: { uri: string | null | undefined; label: string }) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) {
    return <T variant="muted">Photo unavailable.</T>;
  }
  return (
    <Image
      source={{ uri }}
      accessibilityLabel={label}
      style={{ width: '100%', height: 180 }}
      contentFit="cover"
      onError={() => setFailed(true)}
    />
  );
}

function Filter({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: selected ? theme.colors.ink : theme.colors.line }}>
      <T>{label}</T>
    </Pressable>
  );
}
