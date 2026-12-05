import type { GarminActivityDetail } from '@/domain/garminConnect';
import { formatUkDate } from '@/domain/dates';
import { garminDetailIds } from '@/domain/workoutTrace';
import { formatDistance, type DeviceWorkout, type DistanceUnit } from '@/domain/workoutRoute';

/** Card heading on Map Route > Saved routes. */
export const RECORDED_ROUTES_TITLE = 'Recorded runs, walks and rides';

export const RECORDED_ROUTES_INTRO =
  'Outdoor sessions from Garmin and Apple Health. A session both recorded shows once.';

export const RECORDED_ROUTES_EMPTY =
  'No outdoor runs, walks or rides from Garmin or Apple Health yet.';

export const REFRESH_ROUTES = 'Refresh routes from Garmin and Apple Health';
export const REFRESH_ROUTES_PENDING = 'Checking Garmin and Apple Health';

export const REFRESH_GARMIN = 'Refresh Garmin';
export const REFRESH_GARMIN_PENDING = 'Checking Garmin';
/** Shown on the Garmin connected card while the refresh runs. */
export const REFRESH_GARMIN_RUNNING = 'Refreshing…';

/** Updated 18:25. Local time, 24-hour. */
export function refreshedAtLine(time: string): string {
  return `Updated ${time}`;
}

export const REFRESH_UP_TO_DATE = 'Up to date';

/** Garmin accepted the request. New data comes by push, a minute or two later. */
export const REFRESH_GARMIN_ASKED_TAIL =
  'Asked Garmin to resend anything newer. It can take a minute or two to arrive.';

export const REFRESH_ROUTES_FAILED = "Couldn't refresh just now. Your list is unchanged. Try again in a minute.";

/** How many recorded sessions show before "Show all". */
export const RECORDED_ROUTES_SHOWN = 6;

export type RecordedRouteRow = {
  id: string;
  title: string;
  line: string;
  startedAt: string;
  garmin: boolean;
  apple: boolean;
  deviceName: string | null;
};

const TWO_MINUTES_MS = 2 * 60 * 1000;

function routeSources(workout: DeviceWorkout): { garmin: boolean; apple: boolean } {
  const garmin = Boolean(workout.garminSummaryId) || workout.origin === 'garmin' || workout.id.startsWith('garmin:');
  const apple = !workout.id.startsWith('garmin:');
  return { garmin, apple: garmin ? apple : true };
}

function garminDistance(workout: DeviceWorkout, details: readonly GarminActivityDetail[]): number | null {
  const summary = workout.garminSummaryId ?? (workout.id.startsWith('garmin:') ? workout.id : '');
  if (!summary) return null;
  const ids = new Set(garminDetailIds(summary));
  const found = details.find((detail) => ids.has(detail.summaryId) && typeof detail.distanceMetres === 'number' && detail.distanceMetres > 0);
  return found?.distanceMetres ?? null;
}

function sameSession(left: DeviceWorkout, right: DeviceWorkout): boolean {
  if (left.garminSummaryId && left.garminSummaryId === right.garminSummaryId) return true;
  const gap = Math.abs(Date.parse(left.startedAt) - Date.parse(right.startedAt));
  return Number.isFinite(gap) && gap <= TWO_MINUTES_MS;
}

/**
 * Outdoor sessions that may hold a mapped path, newest first.
 * The merged workout list already folds a Garmin and Apple Health copy into one row;
 * a second pass drops anything that still starts within two minutes of a kept row.
 */
export function recordedRouteRows(
  workouts: readonly DeviceWorkout[],
  details: readonly GarminActivityDetail[],
  unit: DistanceUnit = 'km',
): RecordedRouteRow[] {
  const outdoor = workouts
    .filter((workout) => workout.routeExpected && Number.isFinite(Date.parse(workout.startedAt)))
    .sort((left, right) => (left.startedAt < right.startedAt ? 1 : left.startedAt > right.startedAt ? -1 : 0));
  const kept: DeviceWorkout[] = [];
  for (const workout of outdoor) {
    if (kept.some((other) => other.id === workout.id || sameSession(other, workout))) continue;
    kept.push(workout);
  }
  return kept.map((workout) => {
    const metres = workout.distanceMetres ?? garminDistance(workout, details);
    const parts = [formatUkDate(workout.startedAt)];
    if (metres != null && metres > 0) parts.push(formatDistance(metres, unit));
    if (workout.durationMinutes > 0) parts.push(`${workout.durationMinutes} min`);
    const sources = routeSources(workout);
    return {
      id: workout.id,
      title: workout.label || 'Outdoor session',
      line: parts.join(' · '),
      startedAt: workout.startedAt,
      garmin: sources.garmin,
      apple: sources.apple,
      deviceName: sources.garmin ? workout.deviceName ?? null : null,
    };
  });
}

/** Ids a refresh can compare before and after. */
export function sessionKeys(workouts: readonly Pick<DeviceWorkout, 'id' | 'garminSummaryId'>[]): string[] {
  return workouts.map((workout) => workout.garminSummaryId ? `garmin:${workout.garminSummaryId.replace(/^garmin:/, '')}` : workout.id);
}

export function addedCount(before: readonly string[], after: readonly string[]): number {
  const seen = new Set(before);
  return new Set(after.filter((key) => !seen.has(key))).size;
}

export type RefreshNoun = 'activity' | 'route';

/** "Up to date", "Added 1 activity", "Added 3 routes". Adds the Garmin tail when Garmin was asked. */
export function refreshResultLine(input: { added: number; noun: RefreshNoun; garminAsked: boolean }): string {
  const plural = input.noun === 'activity' ? 'activities' : 'routes';
  const head = input.added > 0 ? `Added ${input.added} ${input.added === 1 ? input.noun : plural}` : REFRESH_UP_TO_DATE;
  return input.garminAsked ? `${head}. ${REFRESH_GARMIN_ASKED_TAIL}` : head;
}
