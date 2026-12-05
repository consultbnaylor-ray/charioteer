/**
 * Guided routines for an internal TestFlight build.
 * Set EXPO_PUBLIC_GUIDED_ROUTINES=true in the shell that runs prebuild and the
 * archive. Anything else, including leaving it unset, keeps the screens hidden.
 * A direct open of a routine route goes back to Workouts.
 * A store archive leaves the variable unset.
 */
export function guidedRoutinesEnabled(env?: { EXPO_PUBLIC_GUIDED_ROUTINES?: string }): boolean {
  const value = env === undefined ? process.env.EXPO_PUBLIC_GUIDED_ROUTINES : env.EXPO_PUBLIC_GUIDED_ROUTINES;
  return value === 'true';
}

export const GUIDED_ROUTINES_ENABLED = guidedRoutinesEnabled();
