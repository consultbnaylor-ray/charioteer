import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { useRepository, useSnapshot } from '@/data';
import { isoDay } from '@/domain/dates';
import { shownError } from '@/domain/errors';
import {
  convertHeightField,
  formatHeightCmText,
  heightReadingCm,
  prefillHeightCm,
  type HeightParse,
  type HeightUnitMode,
} from '@/domain/heightEntry';
import {
  latestWaistLine,
  latestWaistPoint,
  latestWeightLine,
  latestWeightPoint,
  weightWaistWrite,
  type WeightReadingDraft,
} from '@/domain/weightEntry';
import { readAppleHealthAccess } from '@/health/link';
import { readAppleHealthBody } from '@/health/sync';
import { WeightFields } from '@/ui/HealthBoard';
import { PlanTick } from '@/ui/PlanTick';
import { statsToneColors } from '@/ui/statsPalette';
import { useAppTheme } from '@/ui/theme';
import { Button, Card, Choice, ErrorNote, Field, T, playSavedHaptic } from '@/ui/ui';

export const WEIGHT_WAIST_SAVED = 'Saved';
export const WEIGHT_WAIST_SHEET_HREF = '/weight-waist';

/**
 * Compact weight and waist entry on You.
 * The fields, validation, and writes are the weight sheet's. Figures stay on this
 * screen unless Share weight and body figures is already on.
 */
export function WeightWaistPanel() {
  const snap = useSnapshot();
  const repo = useRepository();
  const router = useRouter();
  const theme = useAppTheme();
  const consent = Boolean(snap.profile?.consentHealth);
  const [draft, setDraft] = useState<WeightReadingDraft | null>(null);
  const draftRef = useRef<WeightReadingDraft | null>(null);
  const savingRef = useRef(false);
  const [resetToken, setResetToken] = useState(0);
  const [heightReset, setHeightReset] = useState(0);
  const [lockHealth, setLockHealth] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const savedHeight = snap.profile?.heightCm ?? null;
  const heightRef = useRef<HeightParse>({ ok: true, cm: savedHeight });
  const [heightEntry, setHeightEntry] = useState<HeightParse>({ ok: true, cm: savedHeight });
  const green = statsToneColors(theme.scheme).good.ink;
  const heightText = savedHeight == null ? '' : String(savedHeight);
  const heightDirty = heightEntry.ok && heightEntry.cm !== savedHeight;
  const weightLine = latestWeightLine(latestWeightPoint(snap.health));
  const waistLine = latestWaistLine(latestWaistPoint(snap.bodyComposition));

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 2500);
    return () => clearTimeout(timer);
  }, [saved]);

  const report = useCallback((next: WeightReadingDraft | null) => {
    draftRef.current = next;
    setDraft(next);
    if (next) setSaved(false);
  }, []);

  const reportHeight = useCallback((next: HeightParse) => {
    heightRef.current = next;
    setHeightEntry(next);
    if (next.ok && next.cm !== savedHeight) setSaved(false);
  }, [savedHeight]);

  function save() {
    const current = draftRef.current;
    const height = heightRef.current;
    if (!consent || pending || savingRef.current) return;
    if (!height.ok) {
      setError(height.error);
      setSaved(false);
      return;
    }
    const heightChanged = height.cm !== savedHeight;
    if (!current && !heightChanged) return;
    const planned = current
      ? weightWaistWrite(current, isoDay(new Date()))
      : { ok: true as const, sample: null, waist: null };
    if (!planned.ok) {
      setError(planned.error);
      setSaved(false);
      return;
    }
    if (!planned.sample && !planned.waist && !heightChanged) return;
    setError(null);
    setPending(true);
    savingRef.current = true;
    draftRef.current = null;
    void (async () => {
      let wroteHeight = false;
      try {
        if (heightChanged) {
          await repo.updateProfile({ heightCm: height.cm });
          wroteHeight = true;
        }
        if (planned.sample) await repo.saveHealth([planned.sample]);
        if (planned.waist) await repo.saveBodyComposition(planned.waist);
        setResetToken((token) => token + 1);
        if (wroteHeight) setLockHealth(true);
        setDraft(null);
        setSaved(true);
        playSavedHaptic();
      } catch (err: unknown) {
        draftRef.current = current;
        setDraft(current);
        if (!wroteHeight) setHeightReset((token) => token + 1);
        setSaved(false);
        setError(shownError(err, 'Could not save.'));
      } finally {
        savingRef.current = false;
        setPending(false);
      }
    })();
  }

  return (
    <Card>
      <T variant="label">Weight and waist</T>
      <T>{weightLine}</T>
      <T>{waistLine}</T>
      <WeightFields
        canSave={consent}
        heightText={heightText}
        resetToken={resetToken}
        onDraft={report}
        beforeDate={(
          <YouHeightField
            canSave={consent}
            savedCm={savedHeight}
            resetToken={heightReset}
            lockHealth={lockHealth}
            onDraft={reportHeight}
          />
        )}
      />
      {consent ? null : (
        <T variant="muted">Health data is off. Turn it on in Privacy & consent to save a weight or a waist.</T>
      )}
      {saved ? (
        <View
          accessibilityRole="text"
          accessibilityLabel={WEIGHT_WAIST_SAVED}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
        >
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <PlanTick done />
          </View>
          <T style={{ color: green }}>{WEIGHT_WAIST_SAVED}</T>
        </View>
      ) : null}
      <ErrorNote>{error}</ErrorNote>
      <Button
        label="Save"
        pending={pending}
        disabled={!consent || pending || (draft == null && !heightDirty)}
        disabledReason={!consent ? undefined : draft == null && !heightDirty ? 'Add a weight or a waist to save.' : undefined}
        onPress={save}
      />
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Open the weight sheet"
        onPress={() => router.push(WEIGHT_WAIST_SHEET_HREF as never)}
        style={{ minHeight: 44, justifyContent: 'center' }}
      >
        <T>Open the weight sheet</T>
      </Pressable>
    </Card>
  );
}

function YouHeightField({
  canSave,
  savedCm,
  resetToken,
  lockHealth,
  onDraft,
}: {
  canSave: boolean;
  savedCm: number | null;
  resetToken: number;
  lockHealth: boolean;
  onDraft: (next: HeightParse) => void;
}) {
  const initial = prefillHeightCm(savedCm, null);
  const anchorRef = useRef<number | null>(initial);
  const edited = useRef(false);
  const seenReset = useRef(resetToken);
  const openedEmpty = useRef(savedCm == null);
  const [unit, setUnit] = useState<HeightUnitMode>('cm');
  const [text, setText] = useState(initial == null ? '' : formatHeightCmText(initial));
  const [healthCm, setHealthCm] = useState<number | null>(null);
  const reading = heightReadingCm(text, unit, anchorRef.current);

  useEffect(() => {
    if (!openedEmpty.current || !canSave || Platform.OS !== 'ios') return;
    let live = true;
    void (async () => {
      const access = await readAppleHealthAccess();
      if (!live || (access !== 'connected' && access !== 'prompt')) return;
      const read = await readAppleHealthBody();
      if (!live || !read.ok) return;
      setHealthCm(read.body.heightCm);
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [canSave]);

  useEffect(() => {
    const reverting = seenReset.current !== resetToken;
    if (reverting) {
      seenReset.current = resetToken;
      edited.current = false;
    }
    if (edited.current) return;
    if (lockHealth && !reverting) return;
    const next = prefillHeightCm(savedCm, lockHealth ? null : healthCm);
    anchorRef.current = next;
    setUnit('cm');
    setText(next == null ? '' : formatHeightCmText(next));
  }, [savedCm, healthCm, resetToken, lockHealth]);

  useEffect(() => {
    onDraft(heightReadingCm(text, unit, anchorRef.current));
  }, [onDraft, text, unit]);

  function chooseUnit(next: HeightUnitMode) {
    if (next === unit) return;
    const shown = convertHeightField(text, unit, next, anchorRef.current);
    if (text.trim() !== '') edited.current = true;
    setUnit(next);
    setText(shown);
  }

  function editText(value: string) {
    edited.current = true;
    const next = heightReadingCm(value, unit, anchorRef.current);
    if (next.ok) anchorRef.current = next.cm;
    setText(value);
  }

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Choice label="cm" selected={unit === 'cm'} onPress={() => chooseUnit('cm')} />
        <Choice label="ft-in" selected={unit === 'ftin'} onPress={() => chooseUnit('ftin')} />
      </View>
      <Field
        label={unit === 'cm' ? 'HEIGHT (CM)' : 'HEIGHT (FT-IN)'}
        value={text}
        onChangeText={editText}
        keyboardType={unit === 'cm' ? 'decimal-pad' : 'default'}
        editable={canSave}
      />
      {!reading.ok ? <T>{reading.error}</T> : null}
    </View>
  );
}
