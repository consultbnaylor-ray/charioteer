import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  HEALTH_BACKFILL_KINDS,
  countStoredHealthKinds,
  healthBackfillMarkerIsStale,
  healthBackfillMarkersToStore,
  healthFullWindowKinds,
  healthKindNeedsFullWindow,
  healthQueryUsesHistory,
  healthUploadUsesFullWindow,
  logVo2QueryFailure,
  vo2QueryFailureLine,
} from '@/domain/healthBackfill';
import { healthRowsToUpload } from '@/domain/healthUpload';

const readSet = 'HKQuantityTypeIdentifierVO2Max';

describe('HealthKit backfill decision', () => {
  it('uses the full year for an empty kind that has not been tried', () => {
    expect(HEALTH_BACKFILL_KINDS).toEqual([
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
    ]);
    expect(healthKindNeedsFullWindow({
      kind: 'vo2_max',
      storedCount: 0,
      marker: null,
      readSetKey: readSet,
    })).toBe(true);
    expect(healthKindNeedsFullWindow({
      kind: 'steps',
      storedCount: 0,
      marker: null,
      readSetKey: readSet,
    })).toBe(false);
    const kinds = healthFullWindowKinds({
      storedCounts: countStoredHealthKinds([
        { id: 'steps-1', kind: 'steps' },
        { id: 'merged:vo2_max:2026-11-29', kind: 'vo2_max' },
      ]),
      markers: {},
      readSetKey: readSet,
    });
    expect(kinds).toEqual([...HEALTH_BACKFILL_KINDS]);
  });

  it('stays on the recent window after one attempt, and again when rows are stored', () => {
    expect(healthKindNeedsFullWindow({
      kind: 'vo2_max',
      storedCount: 0,
      marker: readSet,
      readSetKey: readSet,
    })).toBe(false);
    expect(healthKindNeedsFullWindow({
      kind: 'sleep_hours',
      storedCount: 12,
      marker: null,
      readSetKey: readSet,
    })).toBe(false);
    expect(healthFullWindowKinds({
      storedCounts: { vo2_max: 4, walking_heart_rate: 1, heart_rate_recovery: 1, weight_kg: 1, workout_minutes: 1, sleep_hours: 1, distance_walk_run_m: 1, distance_cycle_m: 1, exercise_minutes: 1, active_energy: 1 },
      markers: {},
      readSetKey: readSet,
    })).toEqual([]);
  });

  it('resets the guard when the kind is still empty after a permission change', () => {
    expect(healthBackfillMarkerIsStale({ marker: readSet, readSetKey: readSet, permissionChanged: true })).toBe(true);
    expect(healthBackfillMarkerIsStale({ marker: readSet, readSetKey: 'next-set', permissionChanged: false })).toBe(true);
    expect(healthBackfillMarkerIsStale({ marker: readSet, readSetKey: readSet, permissionChanged: false })).toBe(false);
    expect(healthBackfillMarkerIsStale({ marker: null, readSetKey: 'next-set', permissionChanged: true })).toBe(false);
    expect(healthKindNeedsFullWindow({
      kind: 'walking_heart_rate',
      storedCount: 0,
      marker: readSet,
      readSetKey: readSet,
      permissionChanged: true,
    })).toBe(true);
    expect(healthKindNeedsFullWindow({
      kind: 'weight_kg',
      storedCount: 0,
      marker: readSet,
      readSetKey: 'next-set',
    })).toBe(true);
    expect(healthKindNeedsFullWindow({
      kind: 'heart_rate_recovery',
      storedCount: 3,
      marker: readSet,
      readSetKey: 'next-set',
      permissionChanged: true,
    })).toBe(false);
    expect(healthBackfillMarkersToStore({ attempted: ['vo2_max', 'steps'], readSetKey: 'next-set' })).toEqual({
      vo2_max: 'next-set',
    });
  });

  it('queries and uploads the year for that kind, including workout rows from the same read', () => {
    expect(healthQueryUsesHistory('vo2_max', ['vo2_max'])).toBe(true);
    expect(healthQueryUsesHistory('vo2_max', [])).toBe(false);
    expect(healthQueryUsesHistory('workout_type_37', ['workout_minutes'])).toBe(true);
    expect(healthUploadUsesFullWindow('strength_minutes', ['workout_minutes'])).toBe(true);
    expect(healthUploadUsesFullWindow('steps', ['vo2_max'])).toBe(false);

    const today = '2026-11-29';
    const rows = healthRowsToUpload([
      { kind: 'vo2_max', value: 44, unit: 'ml/kg/min', recordedOn: '2026-06-01', source: 'healthkit' },
      { kind: 'vo2_max', value: 45, unit: 'ml/kg/min', recordedOn: '2026-11-20', source: 'healthkit' },
      { kind: 'steps', value: 1000, unit: 'steps', recordedOn: '2026-06-01', source: 'healthkit' },
      { kind: 'steps', value: 2000, unit: 'steps', recordedOn: '2026-11-28', source: 'healthkit' },
      { kind: 'workout_type_37', value: 40, unit: 'min', recordedOn: '2026-08-01', source: 'healthkit' },
    ], {
      firstImport: false,
      today,
      stored: [],
      fullWindowKinds: ['vo2_max', 'workout_minutes'],
    });
    expect(rows.map((row) => `${row.kind}:${row.recordedOn}`)).toEqual([
      'vo2_max:2026-06-01',
      'vo2_max:2026-11-20',
      'steps:2026-11-28',
      'workout_type_37:2026-08-01',
    ]);
  });

  it('logs a VO2 query failure in dev without the message, a reading, or a location', () => {
    const error = new Error('HK 51.2 ml/kg/min near latitude 51.5 longitude -0.1');
    error.name = 'HealthKitError';
    const line = vo2QueryFailureLine(error);
    expect(line).toBe('vo2 query failed: HealthKitError');
    expect(line).not.toMatch(/latitude|longitude|gps/i);
    expect(line).not.toContain('51.2');
    expect(line).not.toContain('ml/kg/min');
    expect(vo2QueryFailureLine(new Error('plain'))).toBe('vo2 query failed: error');

    const warnings: string[] = [];
    const original = console.warn;
    console.warn = (message?: unknown) => {
      warnings.push(String(message));
    };
    try {
      logVo2QueryFailure(error, false);
      expect(warnings).toEqual([]);
      logVo2QueryFailure(error, true);
    } finally {
      console.warn = original;
    }
    expect(warnings).toEqual(['[health] vo2 query failed: HealthKitError']);
    expect(warnings.join(' ')).not.toMatch(/latitude|longitude|51/);

    const sync = readFileSync('src/health/sync.ios.ts', 'utf8');
    const helper = readFileSync('src/domain/healthBackfill.ts', 'utf8');
    expect(sync).toContain('logVo2QueryFailure(error)');
    expect(sync).toContain("filterFor('vo2_max')");
    expect(sync).toContain("filterFor('walking_heart_rate')");
    expect(sync).toContain("filterFor('heart_rate_recovery')");
    expect(sync).toContain("filterFor('weight_kg')");
    expect(sync).toContain("filterFor('workout_minutes')");
    expect(sync).toContain("filterFor('sleep_hours')");
    expect(sync).toContain('HKQuantityTypeIdentifierDistanceWalkingRunning');
    expect(sync).toContain('HKQuantityTypeIdentifierDistanceCycling');
    expect(sync).toContain('HKQuantityTypeIdentifierAppleExerciseTime');
    expect(sync).toContain("kind: 'active_energy'");
    expect(helper).not.toMatch(/error\.message|latitude|longitude/);
    const refresh = readFileSync('src/health/catchUp.ts', 'utf8');
    expect(refresh).toContain('healthFullWindowKinds');
    expect(refresh).toContain('fullWindowKinds');
    expect(refresh).toContain('saveHealthBackfillMarkers');
  });
});
