import { Redirect } from 'expo-router';

import { GUIDED_ROUTINES_ENABLED } from '@/domain/guidedRoutinesFlag';
import { DayList } from '@/features/routines/RoutineBrowse';

export default function RoutineDaysScreen() {
  if (!GUIDED_ROUTINES_ENABLED) return <Redirect href="/workouts" />;
  return <DayList />;
}
