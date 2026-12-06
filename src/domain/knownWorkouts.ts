import type { DeviceWorkout } from '@/domain/workoutRoute';

/**
 * The merged Apple Health and Garmin workout list last read on this phone.
 * In memory only, never stored or sent. Callers that cannot reach the health hook
 * (Thumos notes, the briefing, goal figures) read it so a done plan that a watch
 * also recorded is counted once on every screen.
 */
let known: readonly DeviceWorkout[] = [];

export function setKnownWorkouts(rows: readonly DeviceWorkout[]): void {
  known = rows;
}

export function knownWorkouts(): readonly DeviceWorkout[] {
  return known;
}
