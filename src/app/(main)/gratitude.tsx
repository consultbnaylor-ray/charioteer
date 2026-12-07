import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useRepository, useSnapshot } from '@/data';
import { AiCreditLine } from '@/ui/AiCreditLine';
import { isoDay, parseIsoDay, startOfLocalDay } from '@/domain/dates';
import { londonDay } from '@/domain/healthInsights';
import { shownError } from '@/domain/errors';
import {
  filterGratitude,
  formatGratitudeHeader,
  gratitudeCountLabel,
  GRATITUDE_CATEGORIES,
  groupGratitudeByDay,
  planGratitudeEntry,
  resurfaceGratitude,
  sameGratitudeBody,
  type GratitudeCategory,
  type GratitudeEntry,
  type GratitudePhoto,
} from '@/domain/gratitude';
import { dismissSheetBeforePhotoPicker, gratitudePhotoLimitMessage, photoPickerSheetDelay } from '@/domain/gratitudePhotos';
import {
  createComposerSave,
  gratitudeAddView,
  GRATITUDE_SAVED_FLASH_MS,
  gratitudePhotoShareLabel,
} from '@/domain/gratitudeSave';
import { randomId } from '@/domain/id';
import { SHARE_NEW_GRATITUDE, SHARE_NEW_GRATITUDE_HINT, toggleShareId } from '@/domain/profileSharing';
import { DateField } from '@/ui/DateField';
import { OwnerPhoto } from '@/ui/OwnerPhoto';
import { GratitudeSectionShare } from '@/ui/SectionShare';
import { ShareOnProfile } from '@/ui/ShareOnProfile';
import { pickProgressPhoto } from '@/ui/prepareProgressPhoto';
import { dismissKeyboard } from '@/ui/keyboard';
import { ScrollTarget } from '@/ui/ScrollTarget';
import { statsToneColors } from '@/ui/statsPalette';
import { Button, Card, Choice, EditSheet, ErrorNote, Field, playSavedHaptic, Screen, T } from '@/ui/ui';
import { radius, useAppTheme } from '@/ui/theme';

const EXAMPLE = 'My daughter laughing at breakfast';

/** The check-in's green saved colours, for a photo that has just saved. */
function SavedNote({ children }: { children: string }) {
  const theme = useAppTheme();
  const good = statsToneColors(theme.scheme).good;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ backgroundColor: good.bg, borderColor: good.ink, borderWidth: 1, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 12 }}
    >
      <T style={{ color: good.ink }}>{children}</T>
    </View>
  );
}

type PhotoTarget = { kind: 'composer' } | { kind: 'edit' } | { kind: 'entry'; id: string };

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type ReflectState = {
  entryId: string;
  comment: string;
  suggestions: { text: string; added: boolean }[];
  /** Our AI provider refused for billing, so the reflection is the built-in one. */
  notice?: string;
};

/** photoId stays the same on Try again, so a retry never stores the photo twice. */
type PendingPhoto = { entryId: string; photoId: string; bytes: Uint8Array; previewUri: string };

export default function GratitudeDiary() {
  const repo = useRepository();
  const snap = useSnapshot();
  const router = useRouter();
  const theme = useAppTheme();
  const entries = snap.gratitude ?? [];
  const today = londonDay(new Date());
  const [view, setView] = useState<'all' | 'favourites'>('all');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<GratitudeCategory | null>(null);
  const [body, setBody] = useState('');
  const [draftCategory, setDraftCategory] = useState<GratitudeCategory | null>(null);
  const [favourite, setFavourite] = useState(false);
  const [date, setDate] = useState(() => startOfLocalDay(new Date()));
  const [editing, setEditing] = useState<GratitudeEntry | null>(null);
  const [editBody, setEditBody] = useState('');
  const [editCategory, setEditCategory] = useState<GratitudeCategory | null>(null);
  const [editFavourite, setEditFavourite] = useState(false);
  const [editDate, setEditDate] = useState(() => startOfLocalDay(new Date()));
  const [confirmId, setConfirmId] = useState<string | null>(null);
  /** One insert for the composer line, shared by the photo buttons and Add to the diary. */
  const composerSave = useRef(createComposerSave());
  const adding = useRef(false);
  const photoBusy = useRef(false);
  const [composerEntryId, setComposerEntryId] = useState<string | null>(null);
  const [reflect, setReflect] = useState<ReflectState | null>(null);
  const [reflectNote, setReflectNote] = useState<string | null>(null);
  const [reflectingId, setReflectingId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upload, setUpload] = useState<PendingPhoto | null>(null);
  const [photoPending, setPhotoPending] = useState<null | 'camera' | 'library' | 'save' | 'remove'>(null);
  /** The line a photo has just saved onto. Its photo strip shows the green Photo saved note. */
  const [photoSavedFor, setPhotoSavedFor] = useState<string | null>(null);
  /** The composer's own error, shown just above Add to the diary so the keyboard and the list never hide it. */
  const [addError, setAddError] = useState<string | null>(null);
  const [addFailed, setAddFailed] = useState(false);
  const [addFlashed, setAddFlashed] = useState(false);
  const addView = gratitudeAddView({ pending, flashed: addFlashed, failed: addFailed });

  useEffect(() => {
    if (!addFlashed) return;
    const timer = setTimeout(() => setAddFlashed(false), GRATITUDE_SAVED_FLASH_MS);
    return () => clearTimeout(timer);
  }, [addFlashed]);

  useEffect(() => {
    if (!photoSavedFor) return;
    const timer = setTimeout(() => setPhotoSavedFor(null), GRATITUDE_SAVED_FLASH_MS);
    return () => clearTimeout(timer);
  }, [photoSavedFor]);

  /** Typing or changing the line again brings Add to the diary back. */
  function editComposer<V>(set: (value: V) => void) {
    return (value: V) => {
      setAddFlashed(false);
      setAddFailed(false);
      setAddError(null);
      set(value);
    };
  }
  const [viewing, setViewing] = useState<GratitudePhoto | null>(null);
  const [removePhotoId, setRemovePhotoId] = useState<string | null>(null);

  const listed = composerEntryId ? entries.filter((item) => item.id !== composerEntryId) : entries;
  const filtered = filterGratitude(listed, { query, category, favouritesOnly: view === 'favourites' });
  const groups = groupGratitudeByDay(filtered);
  const resurfaced = view === 'all' && !query.trim() && !category ? resurfaceGratitude(listed, today) : null;
  const editingLive = editing ? entries.find((item) => item.id === editing.id) ?? editing : null;
  const editingPhotos = editingLive?.photos ?? [];
  const editingUpload = upload && editing?.id === upload.entryId ? upload : null;
  const composerEntry = composerEntryId ? entries.find((item) => item.id === composerEntryId) ?? null : null;
  const composerPhotos = composerEntry?.photos ?? [];

  function clearComposer() {
    composerSave.current.reset();
    setComposerEntryId(null);
    setBody('');
    setFavourite(false);
    setDraftCategory(null);
    setDate(startOfLocalDay(new Date()));
  }

  async function addEntry() {
    if (adding.current || addView.hold) return;
    dismissKeyboard();
    const plan = planGratitudeEntry(body, isoDay(date), today);
    if (!plan.ok) {
      setAddFailed(false);
      setAddError(plan.message);
      return;
    }
    adding.current = true;
    setPending(true);
    setAddError(null);
    setAddFailed(false);
    setAddFlashed(false);
    const fields = {
      body: plan.body,
      entryDate: plan.entryDate,
      category: draftCategory,
      isFavourite: favourite,
    };
    try {
      // A photo may already have saved this line, or be saving it now.
      // Join that insert, then write the latest text onto the same row.
      const saved = await composerSave.current.ensure(() => repo.addGratitudeEntry(fields));
      if (!saved.created) await repo.updateGratitudeEntry(saved.id, fields);
      clearComposer();
      setAddFlashed(true);
      playSavedHaptic();
    } catch (err) {
      setAddFailed(true);
      setAddError(shownError(err, 'Could not save that line.'));
    } finally {
      adding.current = false;
      setPending(false);
    }
  }

  async function ensureComposerEntry(): Promise<string> {
    const { id } = await composerSave.current.ensure(() => repo.addGratitudeEntry({
      body,
      entryDate: isoDay(date),
      category: draftCategory,
      isFavourite: favourite,
    }));
    setComposerEntryId(id);
    return id;
  }

  function openEdit(entry: GratitudeEntry) {
    setEditing(entry);
    setEditBody(entry.body);
    setEditCategory(entry.category);
    setEditFavourite(entry.isFavourite);
    setEditDate(parseIsoDay(entry.entryDate));
    setRemovePhotoId(null);
    setError(null);
  }

  async function saveEdit() {
    if (!editing) return;
    const plan = planGratitudeEntry(editBody, isoDay(editDate), today);
    if (!plan.ok) {
      setError(plan.message);
      return;
    }
    setPending(true);
    setError(null);
    try {
      await repo.updateGratitudeEntry(editing.id, {
        body: plan.body,
        entryDate: plan.entryDate,
        category: editCategory,
        isFavourite: editFavourite,
      });
      setEditing(null);
    } catch (err) {
      setError(shownError(err, 'Could not save that line.'));
    } finally {
      setPending(false);
    }
  }

  async function toggleStar(entry: GratitudeEntry) {
    setError(null);
    try {
      await repo.updateGratitudeEntry(entry.id, {
        body: entry.body,
        entryDate: entry.entryDate,
        category: entry.category,
        isFavourite: !entry.isFavourite,
      });
    } catch (err) {
      setError(shownError(err, 'Could not update that line.'));
    }
  }

  async function remove(id: string) {
    setError(null);
    setPending(true);
    try {
      await repo.deleteGratitudeEntry(id);
      setConfirmId(null);
      if (composerSave.current.id() === id) {
        composerSave.current.reset();
        setComposerEntryId(null);
      }
      if (editing?.id === id) setEditing(null);
      if (upload?.entryId === id) setUpload(null);
    } catch (err) {
      setError(shownError(err, 'Could not delete that line.'));
    } finally {
      setPending(false);
    }
  }

  async function reflectOn(entry: GratitudeEntry) {
    setError(null);
    setReflectNote(null);
    if (!snap.profile?.consentAi) {
      setReflectNote('Turn on the coach under Privacy & consent. A reflection sends only this line.');
      return;
    }
    setReflectingId(entry.id);
    try {
      const result = await repo.reflectOnGratitude(entry.body, entry.category);
      setReflect({
        entryId: entry.id,
        comment: result.comment,
        suggestions: result.suggestions.map((text) => ({
          text,
          added: entries.some((item) => sameGratitudeBody(item.body, text)),
        })),
        ...(result.notice ? { notice: result.notice } : {}),
      });
    } catch (err) {
      setError(shownError(err, 'Could not reflect just now.') || null);
    } finally {
      setReflectingId(null);
    }
  }

  async function takeSuggestion(entry: GratitudeEntry, text: string) {
    if (!reflect) return;
    if (entries.some((item) => sameGratitudeBody(item.body, text))) {
      setReflect({
        ...reflect,
        suggestions: reflect.suggestions.map((item) => item.text === text ? { ...item, added: true } : item),
      });
      return;
    }
    setError(null);
    try {
      await repo.addGratitudeEntry({
        body: text,
        entryDate: today,
        category: entry.category,
        isFavourite: false,
      });
      setReflect({
        ...reflect,
        suggestions: reflect.suggestions.map((item) => item.text === text ? { ...item, added: true } : item),
      });
    } catch (err) {
      setError(shownError(err, 'Could not add that line.'));
    }
  }

  async function choosePhoto(source: 'camera' | 'library', target: PhotoTarget) {
    if (photoBusy.current) return;
    setError(null);
    setPhotoSavedFor(null);
    const editSnapshot = target.kind === 'edit' ? editing : null;
    let entryId = target.kind === 'entry' ? target.id : target.kind === 'edit' ? editing?.id ?? null : composerSave.current.id();
    if (target.kind === 'composer') {
      const plan = planGratitudeEntry(body, isoDay(date), today);
      if (!plan.ok) {
        setError(plan.message);
        return;
      }
    }
    if (target.kind !== 'composer' && !entryId) return;
    const live = entryId ? repo.getSnapshot().gratitude.find((item) => item.id === entryId) : null;
    const count = live?.photos.length ?? 0;
    const room = gratitudePhotoLimitMessage(count);
    if (room || (upload && entryId != null && upload.entryId === entryId)) {
      setError(room ?? 'That photo is still saving.');
      return;
    }

    photoBusy.current = true;
    let dismissed = false;
    try {
      if (target.kind === 'edit' && editSnapshot && dismissSheetBeforePhotoPicker(Platform.OS)) {
        setEditing(null);
        dismissed = true;
        await wait(photoPickerSheetDelay(Platform.OS));
      }
      setPhotoPending(source);
      const picked = await pickProgressPhoto(source);
      if (!picked) return;
      if (target.kind === 'composer') entryId = await ensureComposerEntry();
      if (!entryId) return;
      await storePhoto(entryId, { entryId, photoId: randomId(), bytes: picked.bytes, previewUri: picked.previewUri });
    } catch (err) {
      setError(shownError(err, 'Could not add that photo.'));
    } finally {
      photoBusy.current = false;
      setPhotoPending((current) => (current === source ? null : current));
      if (dismissed && editSnapshot) setEditing(editSnapshot);
    }
  }

  async function storePhoto(entryId: string, next: PendingPhoto) {
    setUpload(next);
    setError(null);
    setPhotoPending('save');
    setPhotoSavedFor(null);
    try {
      await repo.addGratitudePhoto(entryId, next.bytes, next.photoId);
      setUpload(null);
      setPhotoSavedFor(entryId);
      playSavedHaptic();
    } catch (err) {
      // The line is already saved. Keep the photo on screen with Try again,
      // which stores this same photo on this same line.
      setError(`Photo not saved. ${shownError(err, 'Could not save that photo.')} Tap Try again.`);
    } finally {
      setPhotoPending((current) => (current === 'save' ? null : current));
    }
  }

  async function removePhoto(id: string) {
    setError(null);
    setPhotoPending('remove');
    try {
      await repo.deleteGratitudePhoto(id);
      setRemovePhotoId(null);
      if (viewing?.id === id) setViewing(null);
    } catch (err) {
      setError(shownError(err, 'Could not remove that photo.'));
    } finally {
      setPhotoPending((current) => (current === 'remove' ? null : current));
    }
  }

  const photoLimit = gratitudePhotoLimitMessage(editingPhotos.length);

  return (
    <Screen
      eyebrow="Private"
      title="Gratitude Diary"
      intro="A list you can come back to. This diary is private. It is not shown to the community. Photos on a line stay private too, and are not sent to Thumos. Thumos sees a few lines of text only if you have allowed the coach."
    >
      <GratitudeSectionShare />
      <AiCreditLine kind="coach" />
      <ShareOnProfile
        boxed
        label={SHARE_NEW_GRATITUDE}
        item="Lines I add later"
        on={snap.sharing.shareNewGratitude}
        apply={(sharing, selected) => ({ ...sharing, shareNewGratitude: selected })}
      />
      <T variant="muted">{SHARE_NEW_GRATITUDE_HINT}</T>
      <ScrollTarget id="diary">
      <T>{gratitudeCountLabel(entries.length)}</T>
      <Card>
        <Field label="A line to keep" value={body} onChangeText={editComposer(setBody)} multiline placeholder={EXAMPLE} maxLength={1000} />
        <DateField label="Date" value={date} onChange={editComposer(setDate)} maximumDate={new Date()} />
        <T variant="label">Tag, if you want</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Choice label="No tag" selected={draftCategory == null} onPress={() => editComposer(setDraftCategory)(null)} />
          {GRATITUDE_CATEGORIES.map((item) => (
            <Choice key={item} label={item} selected={draftCategory === item} onPress={() => editComposer(setDraftCategory)(item)} />
          ))}
        </View>
        <Choice label="Favourite" selected={favourite} onPress={() => editComposer(setFavourite)(!favourite)} />
        <T variant="muted">A photo saves straight away into your private diary.</T>
        <PhotoPickers
          pending={photoPending}
          disabled={photoPending != null || gratitudePhotoLimitMessage(composerPhotos.length) != null}
          onTake={() => void choosePhoto('camera', { kind: 'composer' })}
          onChoose={() => void choosePhoto('library', { kind: 'composer' })}
        />
        <PhotoStrip
          photos={composerPhotos}
          upload={upload && upload.entryId === composerEntryId ? upload : null}
          saving={photoPending === 'save'}
          onView={setViewing}
          onRetry={(next) => void storePhoto(next.entryId, next)}
        />
        {composerEntryId && photoSavedFor === composerEntryId ? <SavedNote>Photo saved</SavedNote> : null}
        <ErrorNote>{addError}</ErrorNote>
        <Button
          label={addView.label}
          pending={pending && !editing}
          pendingLabel="Saving..."
          tone={addView.success ? 'success' : 'primary'}
          disabled={pending || addView.hold}
          onPress={() => void addEntry()}
        />
      </Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Choice label="All" selected={view === 'all'} onPress={() => setView('all')} />
        <Choice label="Favourites" selected={view === 'favourites'} onPress={() => setView('favourites')} />
      </View>
      <Field label="Search" value={query} onChangeText={setQuery} placeholder="Search your lines" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Choice label="Any tag" selected={category == null} onPress={() => setCategory(null)} />
        {GRATITUDE_CATEGORIES.map((item) => (
          <Choice key={item} label={item} selected={category === item} onPress={() => setCategory(item)} />
        ))}
      </View>
      <ErrorNote>{error}</ErrorNote>
      {reflectNote ? (
        <Card>
          <T>{reflectNote}</T>
          <Button label="Privacy & consent" tone="quiet" onPress={() => router.push('/privacy' as never)} />
        </Card>
      ) : null}
      {listed.length === 0 ? (
        <Card>
          <T variant="muted">{EXAMPLE}</T>
          <T variant="muted">An example, greyed out. Yours can be smaller than that.</T>
        </Card>
      ) : null}
      {resurfaced ? (
        <Card featured>
          <View accessibilityLabel={resurfaced.kind === 'on-this-day' ? 'On this day, above the diary' : 'From a while ago, above the diary'}>
            <T variant="label">{resurfaced.kind === 'on-this-day' ? 'On this day' : 'From a while ago'}</T>
            <T variant="muted">A memory from the diary. It is not the next day in the list.</T>
            <T variant="muted">Written on {formatGratitudeHeader(resurfaced.entry.entryDate)}.</T>
            <T>{resurfaced.entry.body}</T>
          </View>
        </Card>
      ) : null}
      {listed.length > 0 && groups.length === 0 ? <T variant="muted">Nothing matches.</T> : null}
      {groups.map((group) => (
        <View key={group.entryDate} style={{ gap: 8 }}>
          <T variant="label">{formatGratitudeHeader(group.entryDate)}</T>
          {group.entries.map((entry) => {
            const cardUpload = upload && upload.entryId === entry.id && editing?.id !== entry.id ? upload : null;
            return (
              <Card key={entry.id}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                  <View style={{ flex: 1, gap: 6 }}>
                    <T>{entry.body}</T>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={entry.isFavourite ? 'Remove favourite' : 'Mark as favourite'}
                    onPress={() => void toggleStar(entry)}
                    style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <T style={{ color: entry.isFavourite ? theme.colors.ink : theme.colors.muted }}>{entry.isFavourite ? '★' : '☆'}</T>
                  </Pressable>
                </View>
                {entry.category ? <T variant="muted">{entry.category}</T> : null}
                <PhotoPickers
                  pending={photoPending}
                  disabled={photoPending != null || gratitudePhotoLimitMessage(entry.photos.length) != null}
                  onTake={() => void choosePhoto('camera', { kind: 'entry', id: entry.id })}
                  onChoose={() => void choosePhoto('library', { kind: 'entry', id: entry.id })}
                />
                <PhotoStrip
                  photos={entry.photos}
                  upload={cardUpload}
                  saving={photoPending === 'save'}
                  onView={setViewing}
                  onRetry={(next) => void storePhoto(entry.id, next)}
                />
                {photoSavedFor === entry.id && editing?.id !== entry.id ? <SavedNote>Photo saved</SavedNote> : null}
                {entry.photos.map((photo, index) => (
                  <ShareOnProfile
                    key={photo.id}
                    label={gratitudePhotoShareLabel(index, entry.photos.length)}
                    item={photo.caption.trim() || 'This gratitude photo'}
                    on={snap.sharing.gratitudePhotoIds.includes(photo.id)}
                    apply={(sharing, selected) => toggleShareId(sharing, 'gratitudePhotoIds', photo.id, selected)}
                  />
                ))}
                <ShareOnProfile
                  label="Share on profile"
                  item={entry.body}
                  on={snap.sharing.gratitudeIds.includes(entry.id)}
                  apply={(sharing, selected) => toggleShareId(sharing, 'gratitudeIds', entry.id, selected)}
                />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Edit" onPress={() => openEdit(entry)} style={menuHit}>
                    <T>Edit</T>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Delete" onPress={() => setConfirmId(entry.id)} style={menuHit}>
                    <T>Delete</T>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Reflect with Thumos"
                    disabled={reflectingId === entry.id}
                    onPress={() => void reflectOn(entry)}
                    style={menuHit}
                  >
                    {reflectingId === entry.id ? <ActivityIndicator color={theme.colors.ink} /> : <T>Reflect with Thumos</T>}
                  </Pressable>
                </View>
                {confirmId === entry.id ? (
                  <View style={{ gap: 8 }}>
                    <T>Delete this line?</T>
                    <Button label="Delete this line" tone="quiet" pending={pending} onPress={() => void remove(entry.id)} />
                    <Button label="Keep it" tone="quiet" onPress={() => setConfirmId(null)} />
                  </View>
                ) : null}
                {reflect?.entryId === entry.id ? (
                  <View style={{ gap: 8 }}>
                    <T>{reflect.comment}</T>
                    {reflect.notice ? <T variant="muted">{reflect.notice}</T> : null}
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {reflect.suggestions.map((suggestion) => (
                        <Choice
                          key={suggestion.text}
                          label={suggestion.added ? `Added: ${suggestion.text}` : suggestion.text}
                          selected={suggestion.added}
                          onPress={() => {
                            if (!suggestion.added) void takeSuggestion(entry, suggestion.text);
                          }}
                        />
                      ))}
                    </View>
                  </View>
                ) : null}
              </Card>
            );
          })}
        </View>
      ))}
      </ScrollTarget>
      <EditSheet
        visible={editing != null}
        title="Edit this line"
        saveLabel="Save"
        pending={pending}
        onClose={() => { if (!pending) setEditing(null); }}
        onSave={() => void saveEdit()}
      >
        <Field label="Line" value={editBody} onChangeText={setEditBody} multiline maxLength={1000} />
        <DateField label="Date" value={editDate} onChange={setEditDate} maximumDate={new Date()} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Choice label="No tag" selected={editCategory == null} onPress={() => setEditCategory(null)} />
          {GRATITUDE_CATEGORIES.map((item) => (
            <Choice key={item} label={item} selected={editCategory === item} onPress={() => setEditCategory(item)} />
          ))}
        </View>
        <Choice label="Favourite" selected={editFavourite} onPress={() => setEditFavourite((value) => !value)} />
        <T variant="label">Photos</T>
        <T variant="muted">Up to four. They stay private and are not sent to Thumos. A photo saves as soon as you pick it.</T>
        {photoLimit ? <T>{photoLimit}</T> : null}
        <PhotoPickers
          pending={photoPending}
          disabled={photoPending != null || photoLimit != null || editingUpload != null}
          onTake={() => void choosePhoto('camera', { kind: 'edit' })}
          onChoose={() => void choosePhoto('library', { kind: 'edit' })}
        />
        <PhotoStrip
          photos={editingPhotos}
          upload={editingUpload}
          saving={photoPending === 'save'}
          onView={setViewing}
          onRetry={(next) => void storePhoto(editingLive?.id ?? next.entryId, next)}
        />
        {editingLive && photoSavedFor === editingLive.id ? <SavedNote>Photo saved</SavedNote> : null}
        <ErrorNote>{error}</ErrorNote>
      </EditSheet>
      <PhotoViewer
        photo={viewing}
        confirming={viewing != null && removePhotoId === viewing.id}
        pending={photoPending === 'remove'}
        onClose={() => {
          setViewing(null);
          setRemovePhotoId(null);
        }}
        onAskRemove={() => {
          if (viewing) setRemovePhotoId(viewing.id);
        }}
        onKeep={() => setRemovePhotoId(null)}
        onRemove={() => {
          if (viewing) void removePhoto(viewing.id);
        }}
      />
    </Screen>
  );
}

const menuHit = { minHeight: 44, justifyContent: 'center' as const, paddingHorizontal: 4 };

function PhotoPickers({
  pending,
  disabled,
  onTake,
  onChoose,
}: {
  pending: null | 'camera' | 'library' | 'save' | 'remove';
  disabled: boolean;
  onTake: () => void;
  onChoose: () => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <Button label="Take photo" tone="quiet" pending={pending === 'camera'} disabled={disabled} onPress={onTake} />
      <Button label="Choose photo" tone="quiet" pending={pending === 'library'} disabled={disabled} onPress={onChoose} />
    </View>
  );
}

function PhotoStrip({
  photos,
  upload,
  saving,
  onView,
  onRetry,
}: {
  photos: GratitudePhoto[];
  upload: PendingPhoto | null;
  saving: boolean;
  onView: (photo: GratitudePhoto) => void;
  onRetry: (upload: PendingPhoto) => void;
}) {
  const theme = useAppTheme();
  if (!photos.length && !upload) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {photos.map((photo, index) => (
        <Pressable
          key={photo.id}
          accessibilityRole="button"
          accessibilityLabel={photos.length > 1 ? `View photo ${index + 1}` : 'View photo'}
          onPress={() => onView(photo)}
          style={{ width: 96, height: 96, borderRadius: radius.md, overflow: 'hidden', backgroundColor: theme.colors.sunken }}
        >
          {photo.previewUrl ? (
            <OwnerPhoto pointerEvents="none" uri={photo.previewUrl} style={{ width: 96, height: 96 }} contentFit="cover" accessibilityLabel="Gratitude photo" />
          ) : (
            <View pointerEvents="none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <T variant="muted">Photo</T>
            </View>
          )}
          {photos.length > 1 ? (
            <View pointerEvents="none" style={{ position: 'absolute', top: 4, left: 4, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)' }}>
              <T style={{ color: '#F3F3EE', fontSize: 13, lineHeight: 16 }}>{index + 1}</T>
            </View>
          ) : null}
        </Pressable>
      ))}
      {upload ? <SavingThumb previewUri={upload.previewUri} saving={saving} onRetry={() => onRetry(upload)} /> : null}
    </View>
  );
}

function SavingThumb({ previewUri, saving, onRetry }: { previewUri: string; saving: boolean; onRetry: () => void }) {
  return (
    <View style={{ width: 96, gap: 4 }}>
      <View style={{ width: 72, height: 72, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#171717' }}>
        <Image pointerEvents="none" source={{ uri: previewUri }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel="Photo being saved" />
        {saving ? (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' }]}>
            <ActivityIndicator color="#F3F3EE" />
          </View>
        ) : null}
      </View>
      {saving ? <T variant="muted">Saving photo…</T> : <Button label="Try again" tone="quiet" onPress={onRetry} />}
    </View>
  );
}

function PhotoViewer({
  photo,
  confirming,
  pending,
  onClose,
  onAskRemove,
  onKeep,
  onRemove,
}: {
  photo: GratitudePhoto | null;
  confirming: boolean;
  pending: boolean;
  onClose: () => void;
  onAskRemove: () => void;
  onKeep: () => void;
  onRemove: () => void;
}) {
  const theme = useAppTheme();
  return (
    <Modal visible={photo != null} animationType="fade" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'center', padding: 16, backgroundColor: 'rgba(0,0,0,0.72)' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={onClose} style={StyleSheet.absoluteFill} />
        <View style={{ zIndex: 1, backgroundColor: theme.colors.bg, borderRadius: 16, padding: 16, gap: 12 }}>
          <ScrollView
            maximumZoomScale={4}
            minimumZoomScale={1}
            bouncesZoom
            centerContent
            pinchGestureEnabled
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
            style={{ height: 360 }}
          >
            {photo?.previewUrl ? (
              <OwnerPhoto pointerEvents="none" uri={photo.previewUrl} style={{ width: '100%', height: 360 }} contentFit="contain" />
            ) : (
              <View pointerEvents="none" style={{ height: 360, alignItems: 'center', justifyContent: 'center' }}>
                <T variant="muted" numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.7} style={{ textAlign: 'center', width: '100%' }}>Photo unavailable. The picture did not load.</T>
              </View>
            )}
          </ScrollView>
          <T variant="muted">Pinch to zoom.</T>
          {confirming ? (
            <View style={{ gap: 8 }}>
              <T>Remove this photo?</T>
              <Button label="Remove photo" tone="quiet" pending={pending} onPress={onRemove} />
              <Button label="Keep it" tone="quiet" onPress={onKeep} />
            </View>
          ) : (
            <Button label="Remove photo" tone="quiet" onPress={onAskRemove} />
          )}
          <Button label="Close" tone="quiet" accessibilityLabel="Close photo" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
