import { View } from 'react-native';

import { WORKOUT_SOURCE_APPLE } from '@/domain/healthSources';
import { linkedWorkoutLine } from '@/domain/workoutDay';
import type { DeviceWorkout } from '@/domain/workoutRoute';
import { GarminAttribution } from '@/ui/GarminAttribution';
import { T } from '@/ui/ui';

/**
 * The watch workout a done session overlaps. Garmin rows carry the Garmin tag and model;
 * Apple Health rows say so in words. The figures are the recorded workout's, not the plan's.
 */
export function LinkedWorkout({ workout }: { workout: DeviceWorkout }) {
  return (
    <View style={{ gap: 4 }}>
      {workout.origin === 'garmin' ? <GarminAttribution model={workout.deviceName} /> : null}
      {workout.origin === 'apple' ? <T variant="muted">{WORKOUT_SOURCE_APPLE}</T> : null}
      <T>{linkedWorkoutLine(workout)}</T>
    </View>
  );
}
