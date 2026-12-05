/**
 * A HealthKit kind that was turned on after the first import has no stored rows.
 * That kind is read and uploaded for 365 days, once. A later permission change
 * clears the guard while the kind is still empty, so the year is tried again.
 * HealthKit does not say which reads were allowed, so the signal is the read-set
 * key, or a fresh authorization request.
 */

export const HEALTH_BACKFILL_KINDS = [
  'vo2_max',
  'walking_heart_rate',
  'heart_rate_recovery',
  'weight_kg',
  'workout_minutes',
  'sleep_hours',
  'distance_walk_run_m',
  'distance_cycle_m',
  'exercise_minutes',
  'active_energy',
] as const;

export type HealthBackfillKind = (typeof HEALTH_BACKFILL_KINDS)[number];

const WORKOUT_CHILD_KINDS = new Set([
  'strength_minutes',
  'cardio_minutes',
  'conditioning_minutes',
  'other_minutes',
  'session_heart_rate',
]);

export function isHealthBackfillKind(kind: string): kind is HealthBackfillKind {
  return (HEALTH_BACKFILL_KINDS as readonly string[]).includes(kind);
}

/** Minutes that come from the same workout query as workout_minutes. */
export function healthKindFollowsWorkoutBackfill(kind: string): boolean {
  return WORKOUT_CHILD_KINDS.has(kind) || kind.startsWith('workout_type_');
}

export function countStoredHealthKinds(rows: readonly { id?: string; kind: string }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    if (row.id?.startsWith('merged:')) continue;
    counts[row.kind] = (counts[row.kind] ?? 0) + 1;
  }
  return counts;
}

/** True when a stored guard no longer applies because permission changed and the kind is still empty. */
export function healthBackfillMarkerIsStale(input: {
  marker: string | null;
  readSetKey: string | null;
  permissionChanged: boolean;
}): boolean {
  if (input.marker == null) return false;
  if (input.permissionChanged) return true;
  if (input.readSetKey == null) return false;
  return input.marker !== input.readSetKey;
}

/**
 * Full 365-day read when this kind has no stored rows and has not already been
 * tried under the current permission. Kinds outside the backfill list stay put.
 */
export function healthKindNeedsFullWindow(input: {
  kind: string;
  storedCount: number;
  marker: string | null;
  readSetKey: string | null;
  permissionChanged?: boolean;
}): boolean {
  if (!isHealthBackfillKind(input.kind)) return false;
  if (input.storedCount > 0) return false;
  if (input.marker == null) return true;
  return healthBackfillMarkerIsStale({
    marker: input.marker,
    readSetKey: input.readSetKey,
    permissionChanged: input.permissionChanged === true,
  });
}

export function healthFullWindowKinds(input: {
  storedCounts: Readonly<Record<string, number>>;
  markers: Readonly<Record<string, string>>;
  readSetKey: string | null;
  permissionChanged?: boolean;
}): HealthBackfillKind[] {
  return HEALTH_BACKFILL_KINDS.filter((kind) => healthKindNeedsFullWindow({
    kind,
    storedCount: input.storedCounts[kind] ?? 0,
    marker: input.markers[kind] ?? null,
    readSetKey: input.readSetKey,
    permissionChanged: input.permissionChanged,
  }));
}

/** Guards to write after a full-window attempt. The value is the read-set key in force. */
export function healthBackfillMarkersToStore(input: {
  attempted: readonly string[];
  readSetKey: string | null;
}): Record<string, string> {
  const value = input.readSetKey ?? '';
  const next: Record<string, string> = {};
  for (const kind of input.attempted) {
    if (!isHealthBackfillKind(kind)) continue;
    next[kind] = value;
  }
  return next;
}

/** The year-long HealthKit filter, for a backfill kind or for rows that ride along with workouts. */
export function healthQueryUsesHistory(kind: string, fullWindowKinds: readonly string[]): boolean {
  if (fullWindowKinds.includes(kind)) return true;
  if (fullWindowKinds.includes('workout_minutes') && healthKindFollowsWorkoutBackfill(kind)) return true;
  return false;
}

export function healthUploadUsesFullWindow(kind: string, fullWindowKinds: readonly string[]): boolean {
  return healthQueryUsesHistory(kind, fullWindowKinds);
}

/**
 * Dev-only line for a failed VO2 max query.
 * The error message is dropped. It can carry a reading, and it must not carry a location.
 */
export function vo2QueryFailureLine(error: unknown): string {
  let name = 'error';
  if (error instanceof Error && error.name) {
    const cleaned = error.name.replace(/[^A-Za-z]/g, '').slice(0, 40);
    if (cleaned && cleaned !== 'Error') name = cleaned;
  }
  return `vo2 query failed: ${name}`;
}

export function logVo2QueryFailure(error: unknown, dev = typeof __DEV__ !== 'undefined' && __DEV__): void {
  if (dev !== true) return;
  console.warn(`[health] ${vo2QueryFailureLine(error)}`);
}
