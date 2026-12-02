import {
  isHealthDataAvailable,
  queryCategorySamples,
  queryQuantitySamples,
  queryStatisticsCollectionForQuantity,
  queryWorkoutSamples,
  requestAuthorization,
} from '@kingstinct/react-native-healthkit';

import type { HealthKind, NewHealthSample } from '@/data/types';
import { isoDay } from '@/domain/dates';
import { dailyStatisticsAnchor, dailyStatisticsEnd } from '@/health/dayBuckets';
import { shownError } from '@/domain/errors';
import { APPLE_HEALTH_READ_ERROR, HEALTH_UPLOAD_DAYS, isProtectedHealthDataError, shiftIsoDay, type HealthReadFailure } from '@/domain/healthUpload';
import { parseBodyFatPct, parseLeanMassKg } from '@/domain/nutrition';
import { dedupeWorkouts, parseWorkoutActivityType, workoutBucket, workoutTypeKind, workoutTypeMinutes, type WorkoutActivitySlice, type WorkoutSourceMinute, type WorkoutSpan } from '@/domain/fitnessSnapshot';
import { saveWorkoutSources } from '@/health/workoutSources';
import type { WorkoutBucket, WorkoutBucketMap } from '@/domain/nutrition';
import { healthQueryUsesHistory, logVo2QueryFailure } from '@/domain/healthBackfill';
import { HEALTH_SAMPLE_DAYS } from '@/domain/healthVisibility';
import { sleepHoursByWakeDay } from '@/domain/sleepNights';
import { APPLE_HEALTH_READ_TYPES, type AppleHealthBody, type AppleHealthComposition } from '@/health/connection';

export type AppleHealthBodyRead =
  | { ok: true; body: AppleHealthBody }
  | { ok: false; message: string };

export type HealthSyncResult =
  | {
    ok: true;
    samples: NewHealthSample[];
    activeEnergyKcal: number | null;
    composition?: AppleHealthComposition[];
    failedKinds?: HealthReadFailure[];
    /** How many HealthKit kinds were attempted. Compared with failedKinds. */
    attempted?: number;
    /** The phone is locked. Nothing was read, and the card stays as it was. */
    quiet?: boolean;
  }
  | { ok: false; message: string; cause?: unknown };

function workoutSourceName(source: { name?: string; bundleIdentifier?: string } | null | undefined): string {
  const name = source?.name?.trim();
  if (name) return name.slice(0, 60);
  const id = source?.bundleIdentifier ?? '';
  if (id.startsWith('com.apple.')) return 'Apple Watch';
  const tail = id.split('.').filter(Boolean).pop();
  return tail ? tail.slice(0, 60) : 'Apple Health';
}

function add(map: Map<string, number>, day: string, amount: number) {
  map.set(day, (map.get(day) ?? 0) + amount);
}

async function cumulativeByDay(
  type:
    | 'HKQuantityTypeIdentifierDistanceWalkingRunning'
    | 'HKQuantityTypeIdentifierDistanceCycling'
    | 'HKQuantityTypeIdentifierAppleExerciseTime'
    | 'HKQuantityTypeIdentifierActiveEnergyBurned',
  unit: 'm' | 'min' | 'kcal',
  anchor: Date,
  start: Date,
  end: Date,
): Promise<Map<string, number>> {
  const rows = await queryStatisticsCollectionForQuantity(
    type,
    ['cumulativeSum'],
    dailyStatisticsAnchor(anchor),
    { day: 1 },
    { filter: { date: { startDate: start, endDate: dailyStatisticsEnd(end) } }, unit },
  );
  const days = new Map<string, number>();
  for (const row of rows) {
    if (!row.startDate || row.sumQuantity == null || !(row.sumQuantity.quantity > 0)) continue;
    add(days, isoDay(row.startDate), row.sumQuantity.quantity);
  }
  return days;
}

function rows(kind: HealthKind, unit: string, values: Map<string, number>, round: (value: number) => number): NewHealthSample[] {
  return [...values.entries()].map(([recordedOn, value]) => ({
    kind,
    unit,
    recordedOn,
    value: round(value),
    source: 'healthkit' as const,
  }));
}

function oneDecimal(value: number | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 10) / 10;
}

/** Latest weight and height only. A full sync still covers the other readings. */
export async function readAppleHealthBody(): Promise<AppleHealthBodyRead> {
  try {
    if (!isHealthDataAvailable()) {
      return { ok: false, message: 'Apple Health is not available on this device.' };
    }
    const allowed = await requestAuthorization({ toRead: [...APPLE_HEALTH_READ_TYPES] });
    if (!allowed) return { ok: false, message: 'Apple Health access was not granted.' };

    const weight = await queryQuantitySamples('HKQuantityTypeIdentifierBodyMass', {
      limit: 1,
      ascending: false,
      unit: 'kg',
    });
    const height = await queryQuantitySamples('HKQuantityTypeIdentifierHeight', {
      limit: 1,
      ascending: false,
      unit: 'cm',
    });
    const fat = await queryQuantitySamples('HKQuantityTypeIdentifierBodyFatPercentage', {
      limit: 1,
      ascending: false,
      unit: '%',
    }).catch(() => []);
    const lean = await queryQuantitySamples('HKQuantityTypeIdentifierLeanBodyMass', {
      limit: 1,
      ascending: false,
      unit: 'kg',
    }).catch(() => []);
    const latestWeight = weight[0];
    const latestHeight = height[0];
    const latestFat = fat[0];
    const latestLean = lean[0];
    const compositionDay = latestFat ? isoDay(latestFat.startDate) : latestLean ? isoDay(latestLean.startDate) : null;
    return {
      ok: true,
      body: {
        weightKg: oneDecimal(latestWeight?.quantity),
        weightDay: latestWeight ? isoDay(latestWeight.startDate) : null,
        heightCm: oneDecimal(latestHeight?.quantity),
        bodyFatPct: latestFat ? parseBodyFatPct(latestFat.quantity) : null,
        leanMassKg: latestLean ? parseLeanMassKg(latestLean.quantity) : null,
        compositionDay,
      },
    };
  } catch (error) {
    return { ok: false, message: shownError(error, APPLE_HEALTH_READ_ERROR) };
  }
}

/** HealthKit activity segments. Duration is a weight in seconds, not minutes. */
function workoutActivities(activities: readonly { activityType?: unknown; duration?: unknown }[] | null | undefined): WorkoutActivitySlice[] {
  if (!activities) return [];
  return activities.flatMap((activity) => {
    const activityType = parseWorkoutActivityType(activity?.activityType);
    const duration = Number(activity?.duration);
    if (!Number.isFinite(activityType) || activityType <= 0 || !Number.isFinite(duration)) return [];
    return [{ activityType, duration }];
  });
}

function minutes(quantity: number, unit: string): number {
  const name = unit.toLowerCase();
  if (name.startsWith('min')) return quantity;
  if (name.startsWith('hr') || name.startsWith('hour')) return quantity * 60;
  return quantity / 60;
}

/** One HealthKit query. A throw is recorded and the next kind still runs. */
function beginKindReads() {
  const failedKinds: HealthReadFailure[] = [];
  let attempted = 0;
  async function attempt(kind: string, read: () => Promise<void>, onError?: (error: unknown) => void): Promise<void> {
    attempted += 1;
    try {
      await read();
    } catch (error) {
      onError?.(error);
      failedKinds.push({ kind, error });
    }
  }
  return { failedKinds, attempt, count: () => attempted };
}

/**
 * Steps, resting heart rate, and heart rate variability cover the last 365 days.
 * Sleep, weight, workouts, VO2 max, walking heart rate, heart rate recovery,
 * walking and running distance, cycling distance, exercise minutes, and
 * active energy cover 365 days while that kind has no stored rows, then the
 * last 14 days. Active energy also keeps a recent daily average from the
 * days that have a total. Food and water are written separately when a meal
 * is saved.
 */
export async function syncAppleHealth(
  overrides: WorkoutBucketMap = {},
  options?: { authorize?: boolean; fullWindowKinds?: readonly string[] },
): Promise<HealthSyncResult> {
  try {
    if (!isHealthDataAvailable()) {
      return { ok: false, message: 'Apple Health is not available on this device.' };
    }
    if (options?.authorize !== false) {
      const allowed = await requestAuthorization({ toRead: [...APPLE_HEALTH_READ_TYPES] });
      if (!allowed) return { ok: false, message: 'Apple Health access was not granted.' };
    }

    const end = new Date();
    const recentStart = new Date(end.getTime() - 14 * 24 * 60 * 60 * 1000);
    const historyStart = new Date(end.getTime() - HEALTH_SAMPLE_DAYS * 24 * 60 * 60 * 1000);
    const fitnessFilter = { date: { startDate: historyStart, endDate: end } };
    const recentFilter = { date: { startDate: recentStart, endDate: end } };
    const fullWindowKinds = options?.fullWindowKinds ?? [];
    const filterFor = (kind: string) => (healthQueryUsesHistory(kind, fullWindowKinds) ? fitnessFilter : recentFilter);
    const samples: NewHealthSample[] = [];
    const { failedKinds, attempt, count } = beginKindReads();

    await attempt('steps', async () => {
      const steps = await queryStatisticsCollectionForQuantity(
        'HKQuantityTypeIdentifierStepCount',
        ['cumulativeSum'],
        dailyStatisticsAnchor(end),
        { day: 1 },
        { filter: { date: { startDate: historyStart, endDate: dailyStatisticsEnd(end) } }, unit: 'count' },
      );
      const stepDays = new Map<string, number>();
      for (const row of steps) {
        if (!row.startDate || row.sumQuantity == null || !(row.sumQuantity.quantity > 0)) continue;
        add(stepDays, isoDay(row.startDate), row.sumQuantity.quantity);
      }
      samples.push(...rows('steps', 'steps', stepDays, Math.round));
    });

    await attempt('sleep_hours', async () => {
      const sleep = await queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', { limit: 0, filter: filterFor('sleep_hours') });
      // The same year as the other samples. A night is the
      // morning it ended. Watch stages win over a plain "asleep" sample, and a
      // night stored only as time in bed is still kept.
      const sleepDays = sleepHoursByWakeDay(
        sleep.map((sample) => ({
          value: Number(sample.value),
          startMs: sample.startDate.getTime(),
          endMs: sample.endDate.getTime(),
        })),
        (endMs) => isoDay(new Date(endMs)),
      );
      samples.push(...rows('sleep_hours', 'h', sleepDays, (value) => Math.round(value * 10) / 10));
    });

    await attempt('resting_heart_rate', async () => {
      const heart = await queryQuantitySamples('HKQuantityTypeIdentifierRestingHeartRate', {
        limit: 0,
        unit: 'count/min',
        filter: fitnessFilter,
      });
      const heartDays = new Map<string, number>();
      for (const sample of heart) heartDays.set(isoDay(sample.startDate), sample.quantity);
      samples.push(...rows('resting_heart_rate', 'bpm', heartDays, Math.round));
    });

    await attempt('hrv_sdnn', async () => {
      const hrv = await queryQuantitySamples('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', {
        limit: 0,
        unit: 'ms',
        filter: fitnessFilter,
      });
      const hrvDays = new Map<string, number>();
      for (const sample of hrv) hrvDays.set(isoDay(sample.startDate), sample.quantity);
      samples.push(...rows('hrv_sdnn', 'ms', hrvDays, (value) => Math.round(value * 10) / 10));
    });

    await attempt('weight_kg', async () => {
      const weight = await queryQuantitySamples('HKQuantityTypeIdentifierBodyMass', {
        limit: 0,
        unit: 'kg',
        filter: filterFor('weight_kg'),
      });
      const weightDays = new Map<string, number>();
      for (const sample of weight) weightDays.set(isoDay(sample.startDate), sample.quantity);
      samples.push(...rows('weight_kg', 'kg', weightDays, (value) => Math.round(value * 10) / 10));
    });

    const byDay = new Map<string, { bodyFatPct: number | null; leanMassKg: number | null }>();
    await attempt('body_fat', async () => {
      const fat = await queryQuantitySamples('HKQuantityTypeIdentifierBodyFatPercentage', {
        limit: 0,
        unit: '%',
        filter: fitnessFilter,
      });
      for (const sample of fat) {
        const day = isoDay(sample.startDate);
        const current = byDay.get(day) ?? { bodyFatPct: null, leanMassKg: null };
        current.bodyFatPct = parseBodyFatPct(sample.quantity);
        byDay.set(day, current);
      }
    });
    await attempt('lean_mass', async () => {
      const lean = await queryQuantitySamples('HKQuantityTypeIdentifierLeanBodyMass', {
        limit: 0,
        unit: 'kg',
        filter: fitnessFilter,
      });
      for (const sample of lean) {
        const day = isoDay(sample.startDate);
        const current = byDay.get(day) ?? { bodyFatPct: null, leanMassKg: null };
        current.leanMassKg = parseLeanMassKg(sample.quantity);
        byDay.set(day, current);
      }
    });
    const composition: AppleHealthComposition[] = [...byDay.entries()]
      .map(([recordedOn, value]) => ({ recordedOn, bodyFatPct: value.bodyFatPct, leanMassKg: value.leanMassKg }))
      .filter((row) => row.bodyFatPct != null || row.leanMassKg != null);

    await attempt('workout_minutes', async () => {
    const workouts = await queryWorkoutSamples({ limit: 0, filter: filterFor('workout_minutes') });
    const workoutDays = new Map<string, number>();
    const bucketDays: Record<WorkoutBucket, Map<string, number>> = {
      strength: new Map(),
      cardio: new Map(),
      conditioning: new Map(),
      other: new Map(),
    };
    const typeDays = new Map<string, Map<string, number>>();
    const sessionHeart = new Map<string, { total: number; count: number }>();
    const pending: { workout: (typeof workouts)[number]; span: WorkoutSpan; sourceName: string; activities: WorkoutActivitySlice[] }[] = [];
    for (const workout of workouts) {
      const plain = workout.toJSON();
      const startMs = new Date(plain.startDate).getTime();
      const endMs = new Date(plain.endDate).getTime();
      // totalEnergyBurned is not used. Minutes come from the workout duration.
      const length = minutes(plain.duration.quantity, plain.duration.unit);
      if (length <= 0 || !Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        workout.dispose();
        continue;
      }
      pending.push({
        workout,
        sourceName: workoutSourceName(plain.sourceRevision?.source),
        activities: workoutActivities(plain.activities),
        span: {
          activityType: parseWorkoutActivityType(plain.workoutActivityType),
          startMs,
          endMs,
          durationMin: length,
          sourceId: plain.sourceRevision?.source?.bundleIdentifier ?? '',
        },
      });
    }
    const kept = new Set(dedupeWorkouts(pending.map((item) => item.span)));
    const sourceMinutes: WorkoutSourceMinute[] = [];
    for (const item of pending) {
      if (!kept.has(item.span)) {
        item.workout.dispose();
        continue;
      }
      const day = isoDay(new Date(item.span.startMs));
      const length = item.span.durationMin;
      add(workoutDays, day, length);
      // Named segments replace a parent Other workout. The parts add up to this duration.
      const parts = workoutTypeMinutes({
        activityType: item.span.activityType,
        durationMin: length,
        activities: item.activities,
      });
      for (const part of parts) {
        add(bucketDays[workoutBucket(part.activityType, overrides)], day, part.minutes);
        sourceMinutes.push({
          day,
          activityType: part.activityType,
          minutes: part.minutes,
          sourceName: item.sourceName,
        });
        const typeKind = workoutTypeKind(part.activityType);
        const typeMap = typeDays.get(typeKind) ?? new Map<string, number>();
        add(typeMap, day, part.minutes);
        typeDays.set(typeKind, typeMap);
      }
      try {
        const stat = await item.workout.getStatistic('HKQuantityTypeIdentifierHeartRate', 'count/min');
        const average = stat?.averageQuantity?.quantity;
        if (average != null && average > 30 && average < 230) {
          const current = sessionHeart.get(day) ?? { total: 0, count: 0 };
          current.total += average;
          current.count += 1;
          sessionHeart.set(day, current);
        }
      } catch {
        // Heart rate is stored as its own reading. It does not choose the bucket.
      }
      item.workout.dispose();
    }
    const touchedDays = new Set<string>(workoutDays.keys());
    for (const day of touchedDays) {
      for (const bucket of ['strength', 'cardio', 'conditioning', 'other'] as const) {
        if (!bucketDays[bucket].has(day)) bucketDays[bucket].set(day, 0);
      }
    }
    samples.push(...rows('workout_minutes', 'min', workoutDays, Math.round));
    samples.push(...rows('strength_minutes', 'min', bucketDays.strength, Math.round));
    samples.push(...rows('cardio_minutes', 'min', bucketDays.cardio, Math.round));
    samples.push(...rows('conditioning_minutes', 'min', bucketDays.conditioning, Math.round));
    samples.push(...rows('other_minutes', 'min', bucketDays.other, Math.round));
    for (const [kind, days] of typeDays) {
      samples.push(...rows(kind as NewHealthSample['kind'], 'min', days, Math.round));
    }
    const sessionDays = new Map<string, number>();
    for (const [day, stat] of sessionHeart) {
      if (stat.count > 0) sessionDays.set(day, stat.total / stat.count);
    }
    samples.push(...rows('session_heart_rate', 'bpm', sessionDays, Math.round));
    await saveWorkoutSources(sourceMinutes).catch(() => undefined);
    });

    await attempt('vo2_max', async () => {
      const vo2 = await queryQuantitySamples('HKQuantityTypeIdentifierVO2Max', {
        limit: 0,
        unit: 'ml/(kg*min)',
        filter: filterFor('vo2_max'),
      });
      const vo2Days = new Map<string, number>();
      for (const sample of vo2) vo2Days.set(isoDay(sample.startDate), sample.quantity);
      samples.push(...rows('vo2_max', 'ml/kg/min', vo2Days, (value) => Math.round(value * 10) / 10));
    }, (error) => logVo2QueryFailure(error));
    await attempt('walking_heart_rate', async () => {
      const walking = await queryQuantitySamples('HKQuantityTypeIdentifierWalkingHeartRateAverage', {
        limit: 0,
        unit: 'count/min',
        filter: filterFor('walking_heart_rate'),
      });
      const walkingDays = new Map<string, number>();
      for (const sample of walking) walkingDays.set(isoDay(sample.startDate), sample.quantity);
      samples.push(...rows('walking_heart_rate', 'bpm', walkingDays, Math.round));
    });
    await attempt('heart_rate_recovery', async () => {
      const recovery = await queryQuantitySamples('HKQuantityTypeIdentifierHeartRateRecoveryOneMinute', {
        limit: 0,
        unit: 'count/min',
        filter: filterFor('heart_rate_recovery'),
      });
      const recoveryDays = new Map<string, number>();
      for (const sample of recovery) recoveryDays.set(isoDay(sample.startDate), sample.quantity);
      samples.push(...rows('heart_rate_recovery', 'bpm', recoveryDays, Math.round));
    });

    const dailyTotals: {
      kind: HealthKind;
      type: Parameters<typeof cumulativeByDay>[0];
      unit: 'm' | 'min' | 'kcal';
    }[] = [
      { kind: 'distance_walk_run_m', type: 'HKQuantityTypeIdentifierDistanceWalkingRunning', unit: 'm' },
      { kind: 'distance_cycle_m', type: 'HKQuantityTypeIdentifierDistanceCycling', unit: 'm' },
      { kind: 'exercise_minutes', type: 'HKQuantityTypeIdentifierAppleExerciseTime', unit: 'min' },
      { kind: 'active_energy', type: 'HKQuantityTypeIdentifierActiveEnergyBurned', unit: 'kcal' },
    ];
    const foundEnergy: { days: Map<string, number> | null } = { days: null };
    for (const item of dailyTotals) {
      await attempt(item.kind, async () => {
        const start = healthQueryUsesHistory(item.kind, fullWindowKinds) ? historyStart : recentStart;
        const days = await cumulativeByDay(item.type, item.unit, end, start, end);
        samples.push(...rows(item.kind, item.unit, days, Math.round));
        if (item.kind === 'active_energy') foundEnergy.days = days;
      });
    }
    const energyDays = foundEnergy.days;
    let activeEnergyKcal: number | null = null;
    if (energyDays) {
      const today = isoDay(end);
      const earliest = shiftIsoDay(today, 1 - HEALTH_UPLOAD_DAYS);
      const recent = [...energyDays.entries()]
        .filter(([day, value]) => day >= earliest && day <= today && value > 0)
        .map(([, value]) => value);
      if (recent.length) {
        const average = Math.round(recent.reduce((sum, value) => sum + value, 0) / recent.length);
        activeEnergyKcal = average >= 0 && average <= 2500 ? average : null;
      }
    }

    return { ok: true, samples, activeEnergyKcal, composition, failedKinds, attempted: count() };
  } catch (error) {
    if (isProtectedHealthDataError(error)) {
      return { ok: true, samples: [], activeEnergyKcal: null, failedKinds: [], attempted: 0, quiet: true };
    }
    return { ok: false, message: shownError(error, APPLE_HEALTH_READ_ERROR), cause: error };
  }
}
