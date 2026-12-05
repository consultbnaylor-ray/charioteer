import { Redirect } from 'expo-router';

import { GUIDED_ROUTINES_ENABLED } from '@/domain/guidedRoutinesFlag';
import { LevelList } from '@/features/routines/RoutineBrowse';

export default function RoutineLevelScreen() {
  if (!GUIDED_ROUTINES_ENABLED) return <Redirect href="/workouts" />;
  return <LevelList />;
}
