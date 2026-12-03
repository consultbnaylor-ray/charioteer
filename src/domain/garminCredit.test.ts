import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  GARMIN_EXPORT_CREDIT,
  GARMIN_PRIVACY,
  THUMOS_GARMIN_NOTE,
  emptyGarminReadings,
  garminContextHasReadings,
  withGarminExportCredit,
} from '@/domain/garminConnect';

describe('Garmin credits', () => {
  it('says a shortened route is saved, and does not say a path is not stored', () => {
    expect(GARMIN_PRIVACY).toContain('A shortened Garmin route is saved for the map.');
    expect(GARMIN_PRIVACY).toContain('It is not sent to Thumos.');
    expect(GARMIN_PRIVACY).not.toContain('A path is not stored');
    expect(THUMOS_GARMIN_NOTE).toBe('Uses your Garmin data');
  });

  it('credits a download only when a Garmin section has rows', () => {
    expect(withGarminExportCredit({ garmin_dailies: [], garmin_connection: null })).not.toHaveProperty('garmin_credit');
    const credited = withGarminExportCredit({
      profile: { name: 'Alex' },
      garmin_dailies: [{ calendar_date: '2026-12-01', steps: 4000 }],
      garmin_activities: [],
    });
    expect(credited.garmin_credit).toBe(GARMIN_EXPORT_CREDIT);
    expect(Object.keys(credited)[0]).toBe('garmin_credit');
    expect(readFileSync('supabase/functions/account-export/index.ts', 'utf8')).toContain('withGarminExportCredit');
  });

  it('notices stored Garmin summaries and ignores an empty link', () => {
    expect(garminContextHasReadings(emptyGarminReadings())).toBe(false);
    expect(garminContextHasReadings({
      ...emptyGarminReadings(),
      dailies: [{ calendarDate: '2026-12-01', restingHeartRateBpm: 58, averageHeartRateBpm: null, moderateMinutes: null, vigorousMinutes: null }],
    })).toBe(true);
  });
});
