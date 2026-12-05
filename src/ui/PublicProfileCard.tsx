import { OwnerPhoto } from '@/ui/OwnerPhoto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { useRepository, useSnapshot } from '@/data';
import { sharedHealthSamples } from '@/domain/sharedHealth';
import { useHealthSources } from '@/health/useHealthSources';
import type { ProgressPhoto } from '@/data/types';
import { isoDay } from '@/domain/dates';
import { shownError } from '@/domain/errors';
import { interestChipRemovable, interestChipVisible } from '@/domain/interests';
import { planCustomInterest, validateTown } from '@/domain/privacy';
import { compositionForAssessment, WAGON_PUBLIC_LINE, weightPointsFrom } from '@/domain/nutrition';
import { SharedNutritionFacts } from '@/ui/NutritionShare';
import { hiddenShareHref } from '@/domain/hiddenShareTargets';
import { profileStatBoard } from '@/domain/profileStatTiles';
import { BIO_EXAMPLE, BIO_LIMIT, NEVER_SHARED, PHOTO_CAPTION_LIMIT, formatSoberShare, projectPublicProfile } from '@/domain/profileSharing';
import { ProfileStatBoard } from '@/ui/ProfileStatTiles';
import { ShareOnProfile } from '@/ui/ShareOnProfile';
import { progressPhotoLabel } from '@/domain/progressPhotos';
import { formatGbp } from '@/domain/savings';
import { SharedGratitudeLines, SharedHealthPlanFacts, SharedPhotoFrame } from '@/ui/CommunityProfile';
import { MemberAvatar } from '@/ui/MemberAvatar';
import { OwnProfilePhotos, ProfilePhotoEditor } from '@/ui/ProfilePhotoEditor';
import { COMMUNITY_CONSENT_BODY, COMMUNITY_SWITCH_TITLE } from '@/ui/ConsentChoices';
import { Explain } from '@/ui/MoreInfo';
import { offerMessageNotifications } from '@/notifications/register';
import { PHOTO_ALERT_NOTE } from '../../supabase/functions/_shared/buddyPhotoPush';
import { TURN_OFF_MESSAGE_NOTIFICATIONS, notificationsOnFromTurnOff } from '../../supabase/functions/_shared/messagePush';
import { InterestChip } from '@/ui/InterestChip';
import { useAppTheme } from '@/ui/theme';
import { Button, Card, ErrorNote, Field, playSavedHaptic, QuietNote, T } from '@/ui/ui';

export const PUBLIC_PROFILE_HIDDEN = 'Your profile is hidden from others';

/** Shown when Discover has nobody left after blocks and the directory rules. */
export const DISCOVER_EMPTY =
  'No one to show yet. As more people join near you or share your interests, they’ll appear here.';

type SavedField = 'name' | 'town' | 'interests' | 'bio';

export function PublicProfileCard() {
  const snap = useSnapshot();
  const repo = useRepository();
  const { readings } = useHealthSources();
  const theme = useAppTheme();
  const router = useRouter();
  const editParam = useLocalSearchParams<{ edit?: string | string[] }>().edit;
  const editPhotos = (Array.isArray(editParam) ? editParam[0] : editParam) === 'photos';
  const profile = snap.profile;
  const [editing, setEditing] = useState(editPhotos);
  const [name, setName] = useState(profile?.displayName ?? '');
  const [town, setTown] = useState(profile?.town ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const nameRef = useRef(profile?.displayName ?? '');
  const townRef = useRef(profile?.town ?? '');
  const bioRef = useRef(profile?.bio ?? '');
  const [customInterest, setCustomInterest] = useState('');
  const [addingInterest, setAddingInterest] = useState(false);
  const addingInterestRef = useRef(false);
  const [choiceNote, setChoiceNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Partial<Record<SavedField, boolean>>>({});
  const timers = useRef<Partial<Record<SavedField, ReturnType<typeof setTimeout>>>>({});

  useEffect(() => {
    const next = profile?.displayName ?? '';
    nameRef.current = next;
    setName(next);
  }, [profile?.displayName]);

  useEffect(() => {
    const next = profile?.town ?? '';
    townRef.current = next;
    setTown(next);
  }, [profile?.town]);

  useEffect(() => {
    const next = profile?.bio ?? '';
    bioRef.current = next;
    setBio(next);
  }, [profile?.bio]);

  useEffect(() => {
    if (editPhotos) setEditing(true);
  }, [editPhotos]);

  useEffect(() => () => {
    for (const timer of Object.values(timers.current)) {
      if (timer) clearTimeout(timer);
    }
  }, []);

  if (!profile) return null;
  const me = profile;

  const hidden = !me.communityVisible || !me.ageConfirmed18;
  const labels = new Map(snap.interests.map((interest) => [interest.id, interest.label]));
  const now = new Date();
  const figures = compositionForAssessment(snap.bodyComposition);
  const preview = projectPublicProfile({
    now,
    today: isoDay(now),
    displayName: me.displayName,
    bio: me.bio ?? '',
    town: me.town,
    stage: me.stage,
    sobrietyStartedAt: me.sobrietyStartedAt,
    weeklySpendGbp: me.weeklySpendGbp,
    weeklyUnits: me.weeklyUnits,
    interestLabels: me.interestIds.map((id) => labels.get(id) ?? 'Interest'),
    reasons: snap.reasons.map((reason) => ({ body: reason.body, sortOrder: reason.sortOrder })),
    checkIns: snap.checkIns.map((item) => ({ createdAt: item.createdAt })),
    health: sharedHealthSamples(snap.health, readings),
    gratitude: snap.gratitude.map((entry) => ({
      id: entry.id,
      body: entry.body,
      entryDate: entry.entryDate,
      photos: entry.photos.map((photo) => ({
        id: photo.id,
        caption: photo.caption,
        storagePath: photo.storagePath,
        previewUrl: photo.previewUrl,
      })),
    })),
    vision: snap.visionItems.map((item) => ({ id: item.id, caption: item.caption, area: item.area })),
    progressPhotos: snap.progressPhotos.map((photo) => ({
      id: photo.id,
      note: photo.note,
      caption: photo.caption,
      takenOn: photo.takenOn,
      monthIndex: photo.monthIndex,
      visibility: photo.visibility === 'community' ? 'community' : 'private',
    })),
    profilePhotos: (snap.profilePhotos ?? []).map((photo) => ({
      id: photo.id,
      role: photo.role === 'avatar' ? 'avatar' as const : 'gallery' as const,
      caption: photo.caption ?? '',
      position: photo.position ?? 0,
    })),
    pinnedQuoteId: me.pinnedQuoteId,
    nutrition: {
      logs: snap.foodLogs,
      settings: snap.nutrition,
      heightCm: me.heightCm,
      weights: weightPointsFrom(snap.health),
      bodyFatPct: figures.bodyFatPct,
      leanMassKg: figures.leanMassKg,
      waistCm: figures.waistCm,
    },
    healthPlan: snap.healthPlan,
  }, snap.sharing);
  const interestLine = preview.interests.join(' · ');
  const shownProfilePhotos = (snap.profilePhotos ?? []).filter((photo) => !snap.sharing.hiddenProfilePhotoIds.includes(photo.id));
  const avatar = shownProfilePhotos.find((photo) => photo.role === 'avatar');
  const shared = snap.progressPhotos
    .filter((photo) => photo.visibility === 'community')
    .sort((a, b) => a.monthIndex - b.monthIndex || a.takenOn.localeCompare(b.takenOn));

  function tick(field: SavedField) {
    setSaved((current) => ({ ...current, [field]: true }));
    playSavedHaptic();
    const pending = timers.current[field];
    if (pending) clearTimeout(pending);
    timers.current[field] = setTimeout(() => {
      setSaved((current) => ({ ...current, [field]: false }));
    }, 2500);
  }

  function changeName(value: string) {
    nameRef.current = value;
    setName(value);
  }

  function changeTown(value: string) {
    townRef.current = value;
    setTown(value);
  }

  function changeBio(value: string) {
    bioRef.current = value;
    setBio(value);
  }

  async function saveName() {
    const next = nameRef.current.trim();
    if (next === me.displayName) return;
    if (!next) {
      nameRef.current = me.displayName;
      setName(me.displayName);
      setError('Add your name.');
      return;
    }
    setError(null);
    try {
      await repo.updateProfile({ displayName: next });
      tick('name');
    } catch (err) {
      setError(shownError(err, 'Could not save.'));
    }
  }

  async function saveBio() {
    const next = bioRef.current;
    if (next.trim() === (me.bio ?? '').trim()) return;
    setError(null);
    try {
      await repo.updateProfile({ bio: next });
      tick('bio');
    } catch (err) {
      setError(shownError(err, 'Could not save.'));
    }
  }

  async function saveCaption(save: () => Promise<void>) {
    setError(null);
    try {
      await save();
    } catch (err) {
      setError(shownError(err, 'Could not save.'));
      throw err;
    }
  }

  async function saveTown() {
    const next = townRef.current.trim();
    if (next === (me.town ?? '')) return;
    const townError = validateTown(next);
    if (townError) {
      setError(townError);
      return;
    }
    setError(null);
    try {
      await repo.updateProfile({ town: next });
      tick('town');
    } catch (err) {
      setError(shownError(err, 'Could not save.'));
    }
  }

  async function toggleInterest(id: string, selected: boolean) {
    setError(null);
    try {
      await repo.setInterestSelected(id, selected);
      tick('interests');
    } catch (err) {
      setError(shownError(err, 'Could not update that interest.'));
    }
  }

  async function addOwnInterest() {
    if (addingInterestRef.current) return;
    const plan = planCustomInterest(customInterest);
    if (!plan.ok) {
      setError(plan.message);
      return;
    }
    const known = snap.interests.find((item) => item.slug === plan.slug);
    if (known && me.interestIds.includes(known.id)) {
      setCustomInterest('');
      setError(null);
      return;
    }
    addingInterestRef.current = true;
    setAddingInterest(true);
    setError(null);
    try {
      if (known) await repo.setInterestSelected(known.id, true);
      else await repo.addCustomInterest(plan.label);
      setCustomInterest('');
      tick('interests');
    } catch (err) {
      setError(shownError(err, 'Could not add that interest.'));
    } finally {
      addingInterestRef.current = false;
      setAddingInterest(false);
    }
  }

  function turnCommunity(on: boolean) {
    if (!me.ageConfirmed18) return;
    setChoiceNote(null);
    void repo.saveConsents({
      communityVisible: on,
      consentHealth: me.consentHealth,
      consentAi: me.consentAi,
      messageNotifications: me.messageNotifications,
      termsAccepted: true,
    }).catch((err: unknown) => {
      setChoiceNote(shownError(err, 'Could not save that.'));
    });
  }

  function setMessageNotifications(on: boolean) {
    setError(null);
    void repo.saveConsents({
      communityVisible: me.communityVisible,
      consentHealth: me.consentHealth,
      consentAi: me.consentAi,
      messageNotifications: on,
      termsAccepted: true,
    }).then(() => {
      if (on) void offerMessageNotifications(repo).catch((error: unknown) => console.error('message notifications', error));
    }).catch((err: unknown) => setError(shownError(err, 'Could not save that.')));
  }

  function finishEditing() {
    void saveName();
    void saveTown();
    void saveBio();
    setEditing(false);
  }

  return (
    <View style={{ gap: 10 }}>
      <T variant="title">Your public profile</T>
      <Card>
        {hidden ? (
          <View style={{ gap: 8 }}>
            <T variant="title">{PUBLIC_PROFILE_HIDDEN}</T>
            {me.ageConfirmed18 ? (
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                  <T variant="title" style={{ fontSize: 20, flex: 1 }}>{COMMUNITY_SWITCH_TITLE}</T>
                  <Switch
                    accessibilityLabel={COMMUNITY_SWITCH_TITLE}
                    value={me.communityVisible}
                    onValueChange={(value) => turnCommunity(value)}
                    trackColor={{ true: theme.colors.ink, false: theme.colors.line }}
                    thumbColor={theme.colors.surface}
                  />
                </View>
                <Explain title="About Community" about="Community" text={COMMUNITY_CONSENT_BODY} />
                <QuietNote>{choiceNote}</QuietNote>
              </View>
            ) : (
              <T variant="muted">Community is for adults. Confirm you are 18 or over before your profile can be seen.</T>
            )}
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            <T variant="label">Name and interests stay on</T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <MemberAvatar name={preview.displayName} url={avatar?.previewUrl} size={72} />
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="title">{preview.displayName}</T>
                {avatar?.caption ? <T variant="muted">{avatar.caption}</T> : null}
              </View>
            </View>
            <OwnProfilePhotos name={preview.displayName} photos={shownProfilePhotos} />
            {preview.bio ? <T>{preview.bio}</T> : null}
            {editing ? null : (
              <ShareOnProfile
                label="Share bio"
                item="Bio"
                on={snap.sharing.bio}
                apply={(sharing, selected) => ({ ...sharing, bio: selected })}
              />
            )}
            {preview.pinnedQuote ? (
              <View style={{ gap: 4 }}>
                <T variant="title">{preview.pinnedQuote.text}</T>
                <T variant="muted">{preview.pinnedQuote.author} · {preview.pinnedQuote.school} · {preview.pinnedQuote.source}</T>
              </View>
            ) : null}
            <T variant="muted">{preview.town || 'Area not shared'}</T>
            {interestLine ? <T>{interestLine}</T> : null}
            <ProfileStatBoard {...profileStatBoard(preview, { audience: 'owner', sharing: snap.sharing, heightCm: me.heightCm })} mealPhotos={preview.mealPhotos} />
            {preview.stage ? <T>Stage: {preview.stage}</T> : null}
            {preview.sober ? <T>{formatSoberShare(preview.sober)}</T> : null}
            {preview.milestones.length ? <T>{preview.milestones.join(', ')}</T> : null}
            {preview.reasons.map((reason) => <T key={reason}>{reason}</T>)}
            {preview.moneySaved != null ? <T>{formatGbp(preview.moneySaved)} saved</T> : null}
            {preview.unitsAvoided != null ? <T>{preview.unitsAvoided} units avoided</T> : null}
            {preview.moodStreak != null ? <T>Mood streak {preview.moodStreak}</T> : null}
            {preview.health.map((line) => <T key={line}>{line}</T>)}
            <SharedGratitudeLines entries={preview.gratitude} photos={preview.gratitudePhotos} />
            {preview.vision.map((item) => <T key={item.id}>{item.caption}</T>)}
            <SharedNutritionFacts meals={preview.foodDiary} calories={preview.calories} quality={preview.quality} progress={preview.progress} goal={preview.goal} />
            <SharedHealthPlanFacts plan={preview.healthPlan} />
            {preview.wagon ? (
              <View style={{ gap: 4 }}>
                <T>{WAGON_PUBLIC_LINE}</T>
                {preview.wagon.note ? <T variant="muted">{preview.wagon.note}</T> : null}
              </View>
            ) : null}
            <OwnSharedPhotos name={me.displayName} photos={shared} />
          </View>
        )}
        {hidden ? (
          <T variant="muted">Chosen, but not visible until Community is on: {preview.sharedLabels.join(', ')}</T>
        ) : null}
        <ErrorNote>{error}</ErrorNote>
        <Button label={editing ? 'Done' : 'Edit profile'} tone="quiet" onPress={() => (editing ? finishEditing() : setEditing(true))} />
        {editing ? (
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
              <T style={{ flex: 1 }}>{TURN_OFF_MESSAGE_NOTIFICATIONS}</T>
              <Switch
                accessibilityLabel={TURN_OFF_MESSAGE_NOTIFICATIONS}
                value={!me.messageNotifications}
                onValueChange={(turnedOff) => setMessageNotifications(notificationsOnFromTurnOff(turnedOff))}
                trackColor={{ true: theme.colors.ink, false: theme.colors.line }}
                thumbColor={theme.colors.surface}
              />
            </View>
            <Explain title="About photo alerts" about="photo alerts" text={`${PHOTO_ALERT_NOTE} This switch covers that alert as well.`} />
            <Field label="Name" value={name} onChangeText={changeName} onBlur={() => void saveName()} placeholder="What should we call you?" />
            {saved.name ? <T>Saved ✓</T> : null}
            <Field label="Town or area" value={town} onChangeText={changeTown} onBlur={() => void saveTown()} placeholder="Bristol, or leave blank" />
            {saved.town ? <T>Saved ✓</T> : null}
            <ShareOnProfile
              label="Share town"
              item="Town"
              on={snap.sharing.town}
              apply={(sharing, selected) => ({ ...sharing, town: selected })}
            />
            <T variant="label">Interests</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {snap.interests.filter((interest) => interestChipVisible(interest, me.interestIds.includes(interest.id))).map((interest) => {
                const selected = me.interestIds.includes(interest.id);
                const removable = interestChipRemovable(interest);
                return (
                  <InterestChip
                    key={interest.id}
                    label={interest.label}
                    selected={selected}
                    custom={removable}
                    onPress={() => void toggleInterest(interest.id, !selected)}
                    onRemove={removable ? () => void toggleInterest(interest.id, false) : undefined}
                  />
                );
              })}
            </View>
            {saved.interests ? <T>Saved ✓</T> : null}
            <Field
              label="Add your own interest"
              value={customInterest}
              onChangeText={setCustomInterest}
              placeholder="Climbing, choir, five-a-side…"
              editable={!addingInterest}
              maxLength={40}
            />
            <Button
              label="Add"
              pending={addingInterest}
              disabled={addingInterest || !customInterest.trim()}
              onPress={() => void addOwnInterest()}
            />
            <Field
              label="Bio"
              value={bio}
              onChangeText={changeBio}
              onBlur={() => void saveBio()}
              placeholder={BIO_EXAMPLE}
              multiline
              maxLength={BIO_LIMIT}
            />
            <T variant="muted">{bio.length}/{BIO_LIMIT}</T>
            {saved.bio ? <T>Saved ✓</T> : null}
            <ShareOnProfile
              label="Share bio"
              item="Bio"
              on={snap.sharing.bio}
              apply={(sharing, selected) => ({ ...sharing, bio: selected })}
            />
            <ProfilePhotoEditor />
            <SharedCaptionEditor
              progress={shared}
              vision={snap.visionItems.filter((item) => snap.sharing.visionIds.includes(item.id))}
              gratitude={snap.gratitude.flatMap((entry) => entry.photos.filter((photo) => snap.sharing.gratitudePhotoIds.includes(photo.id)))}
              onSave={saveCaption}
            />
          </View>
        ) : null}
      </Card>
      <HiddenShareLine labels={preview.hiddenLabels} onOpen={(href) => router.push(href as never)} />
      <Explain title="About what stays hidden" about="what stays hidden" text={NEVER_SHARED} />
    </View>
  );
}

function HiddenShareLine({ labels, onOpen }: { labels: string[]; onOpen: (href: string) => void }) {
  if (!labels.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
      <View style={{ minHeight: 44, justifyContent: 'center' }}>
        <T>Hidden:</T>
      </View>
      {labels.map((label, index) => (
        <Pressable
          key={label}
          accessibilityRole="link"
          accessibilityLabel={`Share ${label}`}
          onPress={() => onOpen(hiddenShareHref(label))}
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <T style={{ textDecorationLine: 'underline' }}>{index < labels.length - 1 ? `${label},` : label}</T>
        </Pressable>
      ))}
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Change what I share"
        onPress={() => onOpen(hiddenShareHref())}
        style={{ minHeight: 44, justifyContent: 'center' }}
      >
        <T style={{ textDecorationLine: 'underline' }}>Change ›</T>
      </Pressable>
    </View>
  );
}

function OwnSharedPhotos({ name, photos }: { name: string; photos: ProgressPhoto[] }) {
  if (!photos.length) return null;
  const before = photos[0];
  const now = photos[photos.length - 1];
  return (
    <View style={{ gap: 10 }}>
      <T variant="label">Shared photos</T>
      <T variant="muted">{name} chose to show these. Private photos stay hidden.</T>
      {photos.length >= 2 && before && now && before.id !== now.id ? (
        <View style={{ gap: 10, alignSelf: 'stretch' }}>
          <View style={{ gap: 6, alignSelf: 'stretch' }}>
            <T variant="label">Before</T>
            <SharedPhotoFrame photo={before} />
          </View>
          <View style={{ gap: 6, alignSelf: 'stretch' }}>
            <T variant="label">Now</T>
            <SharedPhotoFrame photo={now} />
          </View>
        </View>
      ) : null}
      {photos.map((photo) => (
        <View key={photo.id} style={{ gap: 6 }}>
          <SharedPhotoFrame photo={photo} />
          <T variant="label">Shared</T>
          <T>{progressPhotoLabel(photo.monthIndex, photo.takenOn)}</T>
          {photo.caption ? <T variant="muted">{photo.caption}</T> : null}
        </View>
      ))}
    </View>
  );
}

function SharedCaptionEditor({
  progress,
  vision,
  gratitude,
  onSave,
}: {
  progress: ProgressPhoto[];
  vision: { id: string; caption: string; previewUrl: string | null }[];
  gratitude: { id: string; caption: string; previewUrl: string | null }[];
  onSave: (save: () => Promise<void>) => Promise<void>;
}) {
  const repo = useRepository();
  const rows = [
    ...progress.map((photo) => ({
      key: photo.id,
      label: progressPhotoLabel(photo.monthIndex, photo.takenOn),
      uri: photo.previewUrl,
      caption: photo.caption,
      save: (caption: string) => onSave(() => repo.updateProgressPhoto(photo.id, { caption })),
    })),
    ...vision.map((item) => ({
      key: item.id,
      label: 'Vision photo',
      uri: item.previewUrl,
      caption: item.caption,
      save: (caption: string) => onSave(() => repo.updateVisionItem(item.id, { caption })),
    })),
    ...gratitude.map((photo) => ({
      key: photo.id,
      label: 'Gratitude photo',
      uri: photo.previewUrl,
      caption: photo.caption,
      save: (caption: string) => onSave(() => repo.updateGratitudePhoto(photo.id, { caption })),
    })),
  ];
  return (
    <View style={{ gap: 10 }}>
      <T variant="label">Captions</T>
      <T variant="muted">These words appear under a shared photo. A private note stays on the photo and is not shown here.</T>
      {rows.length === 0 ? <T variant="muted">No shared photos yet.</T> : null}
      {rows.map((row) => (
        <View key={row.key} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <PhotoThumb uri={row.uri} label={row.label} />
          <View style={{ flex: 1, gap: 6 }}>
            <CaptionField initial={row.caption} onSave={row.save} />
          </View>
        </View>
      ))}
    </View>
  );
}

function PhotoThumb({ uri, label }: { uri: string | null; label: string }) {
  const theme = useAppTheme();
  return (
    <View style={{ width: 72, height: 72, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.colors.sunken }}>
      {uri ? (
        <OwnerPhoto uri={uri} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={label} />
      ) : (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 4 }]}>
          <T variant="muted">Photo</T>
        </View>
      )}
    </View>
  );
}

function CaptionField({ initial, onSave }: { initial: string; onSave: (caption: string) => Promise<void> }) {
  const [value, setValue] = useState(initial);
  const ref = useRef(initial);
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    ref.current = initial;
    setValue(initial);
  }, [initial]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function save() {
    if (ref.current === initial) return;
    try {
      await onSave(ref.current);
    } catch {
      return;
    }
    setSaved(true);
    playSavedHaptic();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaved(false), 2500);
  }

  return (
    <View style={{ gap: 6 }}>
      <Field
        label="Caption"
        value={value}
        onChangeText={(text) => {
          ref.current = text;
          setValue(text);
        }}
        onBlur={() => void save()}
        maxLength={PHOTO_CAPTION_LIMIT}
        placeholder="A few words under this photo"
      />
      {saved ? <T>Saved ✓</T> : null}
    </View>
  );
}
