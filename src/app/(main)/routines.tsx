import { Redirect } from 'expo-router';

import { GUIDED_ROUTINES_ENABLED } from '@/domain/guidedRoutinesFlag';
import { ProgrammeList } from '@/features/routines/RoutineBrowse';

export default function RoutinesScreen() {
  if (!GUIDED_ROUTINES_ENABLED) return <Redirect href="/workouts" />;
  return <ProgrammeList />;
}
