import { Redirect } from 'expo-router';

import { GUIDED_ROUTINES_ENABLED } from '@/domain/guidedRoutinesFlag';
import { RoutinePlayer } from '@/features/routines/RoutinePlayer';

export default function RoutinePlayScreen() {
  if (!GUIDED_ROUTINES_ENABLED) return <Redirect href="/workouts" />;
  return <RoutinePlayer />;
}
