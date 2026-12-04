import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';

import {
  ROUTINE_CATALOGUE,
  daySummary,
  doseText,
  findRoutineSession,
  moveLine,
  type RoutineCatalogue,
} from '@/features/routines/catalogue';
import { Button, Card, Screen, T } from '@/ui/ui';

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

export function GuidedRoutinesEntry({ onPress }: { onPress: () => void }) {
  return (
    <Card onPress={onPress} accessibilityLabel="Guided routines">
      <T variant="title">Guided routines</T>
      <T>Arms, legs, then a short home HIIT.</T>
      <T variant="muted">Hint: start with Arms, then pick a level.</T>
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

export function ProgrammeList({ catalogue = ROUTINE_CATALOGUE }: { catalogue?: RoutineCatalogue }) {
  const router = useRouter();
  return (
    <Screen eyebrow="Workouts" title="Guided routines" intro="Pick a programme.">
      {catalogue.programmes.map((programme) => (
        <Card
          key={programme.id}
          onPress={() => router.push({ pathname: '/routine-level', params: { programmeId: programme.id } })}
          accessibilityLabel={`${programme.name}. ${programme.blurb}`}
        >
          <T variant="display">{programme.name}</T>
          <T>{programme.blurb}</T>
          <T variant="muted">{programme.levels.map((level) => level.name).join(', ')}</T>
        </Card>
      ))}
      <T variant="muted">Hint: Arms, then legs, then Home-gym HIIT.</T>
      <Button label="Back" tone="quiet" onPress={() => router.back()} />
    </Screen>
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
          accessibilityLabel={`${level.name}. ${level.days.length} days.`}
        >
          <T variant="display">{level.name}</T>
          <T>{level.days.length} days · {level.restSeconds} s rest</T>
        </Card>
      ))}
      <T variant="muted">Hint: tap the level that fits today.</T>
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
      return { day: day.day, summary: daySummary(lines), count: day.moves.length };
    });
  }, [catalogue, level, programme]);
  if (!programme || !level) return <MissingSession />;
  return (
    <Screen eyebrow="Workouts" title={`${programme.name} · ${level.name}`} intro="Pick a day.">
      {named.map((day) => (
        <Card
          key={day.day}
          onPress={() => router.push({
            pathname: '/routine-preview',
            params: { programmeId: programme.id, levelId: level.id, day: String(day.day) },
          })}
          accessibilityLabel={`Day ${day.day}. ${day.count} moves.`}
        >
          <T variant="title">Day {day.day}</T>
          <T>{day.count} moves</T>
          <T variant="muted">{day.summary}</T>
        </Card>
      ))}
      <T variant="muted">Hint: x10 means reps. 20 s means keep going for that long.</T>
      <Button label="Back" tone="quiet" onPress={() => router.back()} />
    </Screen>
  );
}

export function SessionPreview({ catalogue = ROUTINE_CATALOGUE }: { catalogue?: RoutineCatalogue }) {
  const router = useRouter();
  const params = useLocalSearchParams<{ programmeId?: string; levelId?: string; day?: string }>();
  const dayNumber = Number(one(params.day));
  const session = Number.isInteger(dayNumber)
    ? findRoutineSession(catalogue, one(params.programmeId), one(params.levelId), dayNumber)
    : null;
  if (!session) return <MissingSession />;
  return (
    <Screen
      eyebrow="Workouts"
      title={`Day ${session.day.day}`}
      intro={`${session.programme.name} · ${session.level.name}`}
      footer={(
        <Button
          label="Start"
          onPress={() => router.push({
            pathname: '/routine-play',
            params: { programmeId: session.programme.id, levelId: session.level.id, day: String(session.day.day) },
          })}
        />
      )}
    >
      {session.moves.map((move, index) => (
        <Card key={`${move.exerciseId}-${index}`}>
          <T variant="title">{move.name}</T>
          <T variant="display">{doseText(move)}</T>
        </Card>
      ))}
      <T variant="muted">Hint: tick Done after each move. Rest sits between them.</T>
    </Screen>
  );
}
