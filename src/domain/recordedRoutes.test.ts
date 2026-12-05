import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { mergeWorkouts } from '@/domain/healthSources';
import {
  addedCount,
  RECORDED_ROUTES_TITLE,
  REFRESH_GARMIN,
  REFRESH_ROUTES,
  REFRESH_UP_TO_DATE,
  recordedRouteRows,
  refreshResultLine,
  sessionKeys,
} from '@/domain/recordedRoutes';
import type { GarminActivity, GarminActivityDetail } from '@/domain/garminConnect';
import type { DeviceWorkout } from '@/domain/workoutRoute';

function garmin(id: string, startedAt: string, type = 'RUNNING', name = 'South Derbyshire Running', seconds = 1908): GarminActivity {
  return {
    summaryId: id,
    activityType: type,
    activityName: name,
    startedAt,
    durationSeconds: seconds,
    averageHeartRateBpm: 150,
    trainingEffect: null,
    anaerobicEffect: null,
  } as GarminActivity;
}

function apple(id: string, startedAt: string, minutes = 32): DeviceWorkout {
  return {
    id,
    activityType: 37,
    label: 'Run',
    startedAt,
    durationMinutes: minutes,
    distanceMetres: 5010,
    energyKcal: 400,
    averageHeartRate: 151,
    routeExpected: true,
  };
}

const detail = (summaryId: string, metres: number): GarminActivityDetail => ({
  summaryId,
  calendarDate: '2026-11-29',
  durationSeconds: 1908,
  distanceMetres: metres,
  averageHeartRateBpm: 150,
  activeKilocalories: 400,
});

describe('recorded routes', () => {
  it('lists a Garmin-only outdoor run that matches no saved route, with Garmin distance', () => {
    const merged = mergeWorkouts([], [garmin('25233586880', '2026-11-29T10:02:14Z')]);
    const rows = recordedRouteRows(merged, [detail('25233586880-detail', 5000)]);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe('garmin:25233586880');
    expect(rows[0].title).toBe('South Derbyshire Running');
    expect(rows[0].line).toContain('29 Nov');
    expect(rows[0].line).toContain('5 km');
    expect(rows[0].line).toContain('32 min');
    expect(rows[0].garmin).toBe(true);
    expect(rows[0].line).not.toContain('Garmin');
  });

  it('shows the same run once when Garmin and Apple Health both recorded it', () => {
    const merged = mergeWorkouts(
      [apple('HK-1', '2026-11-29T10:02:20Z')],
      [garmin('25233586880', '2026-11-29T10:02:14Z')],
    );
    const rows = recordedRouteRows(merged, [detail('25233586880-detail', 5000)]);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe('HK-1');
    expect(rows[0].garmin).toBe(true);
    expect(rows[0].apple).toBe(true);
    expect(rows[0].line).not.toContain('Garmin and Apple Health');
  });

  it('drops a leftover copy that starts within two minutes of a kept row', () => {
    const rows = recordedRouteRows([
      apple('HK-1', '2026-11-29T10:02:20Z'),
      { ...apple('garmin:1', '2026-11-29T10:03:00Z'), origin: 'garmin', garminSummaryId: '1' },
    ], []);
    expect(rows).toHaveLength(1);
  });

  it('leaves out indoor sessions and orders newest first', () => {
    const merged = mergeWorkouts(
      [apple('HK-old', '2026-11-20T08:00:00Z')],
      [garmin('9', '2026-11-28T07:26:59Z', 'HIIT', 'HIIT', 1208), garmin('10', '2026-11-29T10:02:14Z')],
    );
    const rows = recordedRouteRows(merged, []);
    expect(rows.map((row) => row.id)).toEqual(['garmin:10', 'HK-old']);
  });

  it('counts new sessions between two reads', () => {
    const before = sessionKeys([{ id: 'HK-1', garminSummaryId: null }]);
    const after = sessionKeys([{ id: 'HK-1', garminSummaryId: null }, { id: 'HK-2', garminSummaryId: '77' }]);
    expect(after).toEqual(['HK-1', 'garmin:77']);
    expect(addedCount(before, after)).toBe(1);
    expect(addedCount(after, after)).toBe(0);
  });

  it('says Up to date or Added N in plain words', () => {
    expect(refreshResultLine({ added: 0, noun: 'activity', garminAsked: false })).toBe(REFRESH_UP_TO_DATE);
    expect(refreshResultLine({ added: 1, noun: 'activity', garminAsked: false })).toBe('Added 1 activity');
    expect(refreshResultLine({ added: 3, noun: 'route', garminAsked: false })).toBe('Added 3 routes');
    expect(refreshResultLine({ added: 0, noun: 'route', garminAsked: true })).toMatch(/^Up to date\. Asked Garmin/);
  });
});

describe('refresh wiring', () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

  it('puts one recorded-routes card with a refresh on Map Route > Saved routes', () => {
    const screen = read('app/(main)/outside-map.tsx');
    expect(screen.match(/<RecordedRoutesCard \/>/g)).toHaveLength(1);
    const card = read('ui/RecordedRoutesCard.tsx');
    expect(card).toContain('REFRESH_ROUTES');
    expect(card).toContain('pending={refresh.refreshing}');
    expect(RECORDED_ROUTES_TITLE).toMatch(/Recorded/);
    expect(REFRESH_ROUTES).toBe('Refresh routes from Garmin and Apple Health');
  });

  it('puts a Refresh Garmin button on More Garmin Stats', () => {
    const screen = read('app/(main)/garmin-stats.tsx');
    expect(screen).toContain('<GarminRefreshCard connected={readings.connected} />');
    expect(REFRESH_GARMIN).toBe('Refresh Garmin');
  });

  it('refreshes in the background and keeps the list on failure', () => {
    const hook = read('health/useSourceRefresh.ts');
    expect(hook).toContain('reloadHealthSourcesNow');
    expect(hook).toContain('busy.current');
    expect(hook).toContain('setError(failed)');
    expect(hook).not.toMatch(/setRows|clear/);
  });
});
