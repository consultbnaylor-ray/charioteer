import { Redirect } from 'expo-router';

import { GUIDED_ROUTINES_ENABLED } from '@/domain/guidedRoutinesFlag';
import { SessionPreview } from '@/features/routines/RoutineBrowse';

export default function RoutinePreviewScreen() {
  if (!GUIDED_ROUTINES_ENABLED) return <Redirect href="/workouts" />;
  return <SessionPreview />;
}
