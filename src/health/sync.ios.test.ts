import { beforeEach, describe, expect, it, vi } from 'vitest';

import { appleHealthReadFace } from '@/domain/healthUpload';
import { syncAppleHealth } from '@/health/sync.ios';

const queryStatisticsCollectionForQuantity = vi.hoisted(() => vi.fn());
const queryQuantitySamples = vi.hoisted(() => vi.fn());
const queryCategorySamples = vi.hoisted(() => vi.fn());
const queryWorkoutSamples = vi.hoisted(() => vi.fn());

vi.mock('@kingstinct/react-native-healthkit', () => ({
  isHealthDataAvailable: () => true,
  requestAuthorization: async () => true,
  queryCategorySamples: (...args: unknown[]) => queryCategorySamples(...args),
  queryQuantitySamples: (...args: unknown[]) => queryQuantitySamples(...args),
  queryStatisticsCollectionForQuantity: (...args: unknown[]) => queryStatisticsCollectionForQuantity(...args),
  queryWorkoutSamples: (...args: unknown[]) => queryWorkoutSamples(...args),
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async () => null,
    setItem: async () => undefined,
  },
}));

function hk(code: number, message = 'HKErrorDomain error'): Error {
  return Object.assign(new Error(`${message} ${code}. reading 8421 steps`), { code });
}

const day = new Date('2026-12-01T08:00:00Z');

describe('Apple Health reads one kind at a time', () => {
  beforeEach(() => {
    queryStatisticsCollectionForQuantity.mockReset();
    queryQuantitySamples.mockReset();
    queryCategorySamples.mockReset();
    queryWorkoutSamples.mockReset();
    queryCategorySamples.mockResolvedValue([]);
    queryWorkoutSamples.mockResolvedValue([]);
    queryQuantitySamples.mockResolvedValue([]);
    queryStatisticsCollectionForQuantity.mockResolvedValue([]);
  });

  it('keeps the other kinds when the steps query throws', async () => {
    queryStatisticsCollectionForQuantity.mockImplementation(async (type: string) => {
      if (type === 'HKQuantityTypeIdentifierStepCount') throw hk(5);
      if (type === 'HKQuantityTypeIdentifierDistanceWalkingRunning') {
        return [{ startDate: day, sumQuantity: { quantity: 1500 } }];
      }
      return [];
    });
    queryQuantitySamples.mockImplementation(async (type: string) => {
      if (type === 'HKQuantityTypeIdentifierRestingHeartRate') return [{ quantity: 55, startDate: day }];
      if (type === 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN') return [{ quantity: 42, startDate: day }];
      return [];
    });

    const result = await syncAppleHealth({}, { authorize: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.samples.map((sample) => sample.kind)).toEqual(expect.arrayContaining(['resting_heart_rate', 'hrv_sdnn', 'distance_walk_run_m']));
    expect(result.samples.some((sample) => sample.kind === 'steps')).toBe(false);
    expect(result.failedKinds?.map((failure) => failure.kind)).toContain('steps');
    expect(result.attempted).toBeGreaterThan(result.failedKinds?.length ?? 0);
    const face = appleHealthReadFace(result.failedKinds ?? [], result.attempted ?? 0);
    expect(face.error).toBeNull();
    expect(face.detail).toBe('Some readings were unavailable just now.');
  });

  it('reports every kind when nothing could be read', async () => {
    const error = hk(5, 'HKErrorDomain error');
    queryStatisticsCollectionForQuantity.mockRejectedValue(error);
    queryQuantitySamples.mockRejectedValue(error);
    queryCategorySamples.mockRejectedValue(error);
    queryWorkoutSamples.mockRejectedValue(error);

    const result = await syncAppleHealth({}, { authorize: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.samples).toEqual([]);
    expect(result.failedKinds?.length).toBe(result.attempted);
    expect(result.attempted).toBeGreaterThan(0);
    expect(appleHealthReadFace(result.failedKinds ?? [], result.attempted ?? 0)).toEqual({
      error: "Apple Health couldn't be read",
      detail: null,
      quiet: false,
    });
  });

  it('treats a locked phone as a quiet skip', async () => {
    const locked = Object.assign(new Error('Protected health data is inaccessible'), { code: 6 });
    queryStatisticsCollectionForQuantity.mockRejectedValue(locked);
    queryQuantitySamples.mockRejectedValue(locked);
    queryCategorySamples.mockRejectedValue(locked);
    queryWorkoutSamples.mockRejectedValue(locked);

    const result = await syncAppleHealth({}, { authorize: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(appleHealthReadFace(result.failedKinds ?? [], result.attempted ?? 0).quiet).toBe(true);
  });
});
