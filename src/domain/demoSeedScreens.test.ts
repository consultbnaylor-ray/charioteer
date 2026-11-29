import { describe, expect, it } from 'vitest';

import { DEMO_GARMIN_RUN_ID, PEOPLE, createDemoDb, demoGarminReadings } from '@/data/demo-seed';
import { garminTrackRoute, sampleGarminTrack } from '@/domain/workoutTrace';

describe('sample account for App Store screenshots', () => {
  const now = new Date('2026-11-29T12:00:00Z');
  const alex = createDemoDb(now).accounts[PEOPLE.alex];

  it('has about 90 days of health history with no duplicate day per reading', () => {
    const days = (kind: string) => alex.health.filter((row) => row.kind === kind).map((row) => row.recordedOn);
    for (const kind of ['steps', 'sleep_hours', 'resting_heart_rate']) {
      const list = days(kind);
      expect(new Set(list).size, kind).toBe(list.length);
      expect(list.length, kind).toBeGreaterThanOrEqual(85);
    }
    expect(days('vo2_max').length).toBeGreaterThanOrEqual(10);
  });

  it('has a saved route and more than five check-ins, so See more has older weeks', () => {
    expect(alex.outdoorRoutes?.length).toBeGreaterThanOrEqual(1);
    expect(alex.checkIns.length).toBeGreaterThan(12);
    expect(new Set(alex.checkIns.map((row) => row.id)).size).toBe(alex.checkIns.length);
  });

  it('has one Garmin run whose stored track draws a route with heart rate', () => {
    const readings = demoGarminReadings(now);
    expect(readings.activities.map((row) => row.summaryId)).toEqual([DEMO_GARMIN_RUN_ID]);
    const route = garminTrackRoute(sampleGarminTrack(now).track);
    expect(route.points.length).toBeGreaterThan(100);
    expect(route.heartSamples.length).toBe(route.points.length);
  });
});
