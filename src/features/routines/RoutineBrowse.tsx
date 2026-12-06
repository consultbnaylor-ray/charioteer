import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ROUTINE_CATALOGUE,
  daySummary,
  doseText,
  findRoutineSession,
  moveLine,
  type RoutineCatalogue,
} from '@/features/routines/catalogue';
import { EQUIPMENT_TEXT, EQUIPMENT_TITLE, HIIT_DAY_HINT, HIIT_PREVIEW_HINT, MOVE_UP_LINE, OPTION_PICKER_HINT, OPTION_PICKER_TITLE, ROUTINE_SAFETY, roundsNoRestLine, routineSource, sessionHeading, showsMoveUp, stepsToggleLabel, WATCH_START_LINE } from '@/features/routines/copy';
import { OptionPicker, useRoutineOption } from '@/features/routines/OptionPicker';
import { StepList } from '@/features/routines/StepList';
import { ExpandableRow } from '@/ui/ExpandableRow';
import { radius, useAppTheme } from '@/ui/theme';
import { Button, Card, Screen, T } from '@/ui/ui';

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

export function GuidedRoutinesEntry({ onPress }: { onPress: () => void }) {
  return (
    <Card>
      <Pressable accessible={false} onPress={onPress}>
        <T variant="title">Guided routines</T>
        <T>Arms, legs, core, and a short HIIT.</T>
      </Pressable>
      <Button
        label="Start a routine ›"
        accessibilityLabel="Start a routine"
        tone="success"
        onPress={onPress}
      />
      <Pressable accessible={false} onPress={onPress}>
        <T variant="muted">Hint: start with Arms, then pick a level.</T>
      </Pressable>
    </Card>
  );
}

function MissingSession() {
  const router = useRouter();
  return (
    <Screen eyebrow="Workouts" title="Guided routines" intro="That session is not in the list.">
      <Button label="Back to programmes" onPress={() => router.replace('/routines')} />
    </Screen>
  );
}

export function ProgrammeMore({ programmeId, levelCount }: { programmeId: string; levelCount: number }) {
  const [open, setOpen] = useState(false);
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const source = routineSource(programmeId);
  return (
    <>
      <Button label="More info" tone="quiet" onPress={() => setOpen(true)} />
      {open ? (
        <Modal visible animationType="slide" transparent onRequestClose={() => setOpen(false)}>
          <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close more info" style={{ flex: 1 }} onPress={() => setOpen(false)} />
            <View style={{ backgroundColor: theme.colors.bg, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, padding: 20, paddingBottom: 20 + insets.bottom, gap: 12 }}>
              <T variant="title">More info</T>
              {source ? <T>{source}</T> : null}
              {showsMoveUp(programmeId, levelCount) ? <T>{MOVE_UP_LINE}</T> : null}
              <T>{ROUTINE_SAFETY}</T>
              <Button label="Close" tone="quiet" onPress={() => setOpen(false)} />
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

/** "Equipment needed?", closed until tapped. Opens in place under the row. */
export function EquipmentNeeded() {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ alignSelf: 'stretch', gap: 8 }}>
      <ExpandableRow label={EQUIPMENT_TITLE} expanded={open} onPress={() => setOpen((value) => !value)} hint={open ? 'Hide' : 'Show'} />
      {open ? <T>{EQUIPMENT_TEXT}</T> : null}
    </View>
  );
}

export function ProgrammeList({ catalogue = ROUTINE_CATALOGUE }: { catalogue?: RoutineCatalogue }) {
  const router = useRouter();
  const [infoId, setInfoId] = useState<string | null>(null);
  const info = catalogue.programmes.find((item) => item.id === infoId);
  return (
    <Screen eyebrow="Workouts" title="Guided routines" intro="Pick a programme.">
      <EquipmentNeeded />
      {catalogue.programmes.map((programme) => (
        <Card key={programme.id}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${programme.name}. ${programme.blurb}`}
            onPress={() => router.push({ pathname: '/routine-level', params: { programmeId: programme.id } })}
          >
            <T variant="display">{programme.name}</T>
            <T>{programme.blurb}</T>
            <T variant="muted">{programme.levels.map((level) => level.name).join(', ')}</T>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`More info, ${programme.name}`} onPress={() => setInfoId(programme.id)}>
            <T variant="muted">More info</T>
          </Pressable>
        </Card>
      ))}
      <T variant="muted">Hint: Arms first. More info is on each programme.</T>
      <Button label="Back" tone="quiet" onPress={() => router.back()} />
      {info ? (
        <ProgrammeInfo programmeId={info.id} levelCount={info.levels.length} onClose={() => setInfoId(null)} />
      ) : null}
    </Screen>
  );
}

function ProgrammeInfo({ programmeId, levelCount, onClose }: { programmeId: string; levelCount: number; onClose: () => void }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const source = routineSource(programmeId);
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close more info" style={{ flex: 1 }} onPress={onClose} />
        <View style={{ backgroundColor: theme.colors.bg, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, padding: 20, paddingBottom: 20 + insets.bottom, gap: 12 }}>
          <T variant="title">More info</T>
          {source ? <T>{source}</T> : null}
          {showsMoveUp(programmeId, levelCount) ? <T>{MOVE_UP_LINE}</T> : null}
          <T>{ROUTINE_SAFETY}</T>
          <Button label="Close" tone="quiet" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

export function LevelList({ catalogue = ROUTINE_CATALOGUE }: { catalogue?: RoutineCatalogue }) {
  const router = useRouter();
  const params = useLocalSearchParams<{ programmeId?: string }>();
  const programme = catalogue.programmes.find((item) => item.id === one(params.programmeId));
  if (!programme) return <MissingSession />;
  return (
    <Screen eyebrow="Workouts" title={programme.name} intro="Pick a level.">
      {programme.levels.map((level) => (
        <Card
          key={level.id}
          onPress={() => router.push({ pathname: '/routine-days', params: { programmeId: programme.id, levelId: level.id } })}
          accessibilityLabel={`${level.name}. ${level.schedule}`}
        >
          <T variant="display">{level.name}</T>
          <T>{level.schedule}</T>
          <T>{level.days.length === 1 ? '1 session' : `${level.days.length} days`}{level.restSeconds > 0 ? ` · rest ${level.restLabel}` : ''}</T>
          {level.rounds > 1 ? <T>{level.rounds} rounds</T> : null}
          {level.note ? <T variant="muted">{level.note}</T> : null}
        </Card>
      ))}
      <T variant="muted">Hint: tap the level that fits today.</T>
      <ProgrammeMore programmeId={programme.id} levelCount={programme.levels.length} />
      <Button label="Back" tone="quiet" onPress={() => router.back()} />
    </Screen>
  );
}

export function DayList({ catalogue = ROUTINE_CATALOGUE }: { catalogue?: RoutineCatalogue }) {
  const router = useRouter();
  const params = useLocalSearchParams<{ programmeId?: string; levelId?: string }>();
  const programme = catalogue.programmes.find((item) => item.id === one(params.programmeId));
  const level = programme?.levels.find((item) => item.id === one(params.levelId));
  const named = useMemo(() => {
    if (!programme || !level) return [];
    return level.days.map((day) => {
      const lines = day.moves.flatMap((move) => {
        const exercise = catalogue.exercises.find((item) => item.id === move.exerciseId);
        return exercise ? [moveLine(exercise.name, move)] : [];
      });
      // A day with options lists the ways to do it, not the moves of the first one.
      const ways = day.options ? day.options.map((option) => option.name).join(' · ') : null;
      return { day: day.day, summary: ways ?? daySummary(lines), count: day.moves.length, cycle: day.cycleIntervals, rounds: day.options ? level.rounds : null };
    });
  }, [catalogue, level, programme]);
  if (!programme || !level) return <MissingSession />;
  return (
    <Screen eyebrow="Workouts" title={`${programme.name} · ${level.name}`} intro={level.schedule}>
      {level.note ? <T variant="muted">{level.note}</T> : null}
      {named.map((day) => (
        <Card
          key={day.day}
          onPress={() => router.push({
            pathname: '/routine-preview',
            params: { programmeId: programme.id, levelId: level.id, day: String(day.day) },
          })}
          accessibilityLabel={day.cycle ? `Day ${day.day}. ${day.cycle} rounds.` : day.rounds ? `Day ${day.day}. ${day.rounds} rounds. ${day.summary}.` : `Day ${day.day}. ${day.count} moves.`}
        >
          <T variant="title">{level.days.length === 1 ? 'Session' : `Day ${day.day}`}</T>
          <T>{day.cycle ? `${day.cycle} rounds` : day.rounds ? `${day.rounds} rounds` : `${day.count} moves`}</T>
          <T variant="muted">{day.summary}</T>
        </Card>
      ))}
      <T variant="muted">{programme.sessionType === 'hiit' ? HIIT_DAY_HINT : 'Hint: a range such as 8–12 is the reps. 20 s is a timed set.'}</T>
      <ProgrammeMore programmeId={programme.id} levelCount={programme.levels.length} />
      <Button label="Back" tone="quiet" onPress={() => router.back()} />
    </Screen>
  );
}

/** More rows than this go under a toggle, so the screen stays short. */
const STEPS_OPEN_MAX = 6;

export function SessionPreview({ catalogue = ROUTINE_CATALOGUE }: { catalogue?: RoutineCatalogue }) {
  const router = useRouter();
  const params = useLocalSearchParams<{ programmeId?: string; levelId?: string; day?: string }>();
  const [stepsOpen, setStepsOpen] = useState(false);
  const dayNumber = Number(one(params.day));
  const first = Number.isInteger(dayNumber)
    ? findRoutineSession(catalogue, one(params.programmeId), one(params.levelId), dayNumber)
    : null;
  const { optionId, choose } = useRoutineOption(one(params.programmeId), one(params.levelId), first?.day.options ?? null);
  const session = first && first.day.options ? findRoutineSession(catalogue, first.programme.id, first.level.id, first.day.day, optionId) : first;
  if (!session) return <MissingSession />;
  const cycling = session.day.cycleIntervals;
  const rows = session.moves.map((move) => ({ name: move.name, dose: doseText(move), note: move.note }));
  const folded = rows.length > STEPS_OPEN_MAX;
  return (
    <Screen
      eyebrow="Workouts"
      title={session.level.days.length === 1 ? 'Session' : `Day ${session.day.day}`}
      intro={sessionHeading(session.programme.name, session.level.name, session.day.day, session.option?.name)}
      footer={(
        <View style={{ gap: 8 }}>
          <T variant="muted">{WATCH_START_LINE}</T>
          <Button
            label="Start Warm-up"
            onPress={() => router.push({
              pathname: '/routine-play',
              params: {
                programmeId: session.programme.id,
                levelId: session.level.id,
                day: String(session.day.day),
                ...(session.option ? { option: session.option.id } : {}),
              },
            })}
          />
        </View>
      )}
    >
      {session.level.note ? <T variant="muted">{session.level.note}</T> : null}
      {session.day.options ? (
        <OptionPicker
          title={OPTION_PICKER_TITLE}
          hint={OPTION_PICKER_HINT}
          options={session.day.options}
          selectedId={session.option?.id ?? null}
          onSelect={choose}
        />
      ) : null}
      {cycling ? <T>{cycling} rounds, in this order. Rest {session.level.restLabel}.</T> : null}
      {session.level.rounds > 1 ? <T>{session.level.restSeconds > 0 ? `${session.level.rounds} rounds. Rest ${session.level.restLabel}.` : roundsNoRestLine(session.level.rounds)}</T> : null}
      {folded ? <Button label={stepsToggleLabel(stepsOpen, rows.length)} tone="quiet" onPress={() => setStepsOpen((open) => !open)} /> : null}
      {!folded || stepsOpen ? <StepList rows={rows} /> : null}
      <T variant="muted">{session.programme.sessionType === 'hiit' ? HIIT_PREVIEW_HINT : 'Hint: warm up first. Tick Done after each set.'}</T>
      <ProgrammeMore programmeId={session.programme.id} levelCount={session.programme.levels.length} />
    </Screen>
  );
}
