import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  GARMIN_EXPORT_CREDIT,
  GARMIN_INSIGHTS_SENTENCE,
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
    expect(THUMOS_GARMIN_NOTE).toBe('This response has been produced, in part, by analysis of your Garmin data');
    expect(GARMIN_INSIGHTS_SENTENCE).toBe('Insights derived in part from Garmin device-sourced data.');
    expect(GARMIN_EXPORT_CREDIT).toBe('Garmin');
    expect(GARMIN_EXPORT_CREDIT).not.toMatch(/train/i);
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
    expect(credited.garmin_dailies).toEqual({
      data_source: 'Garmin',
      records: [{ calendar_date: '2026-12-01', steps: 4000, data_source: 'Garmin' }],
    });
    const modeled = withGarminExportCredit({
      garmin_activities: [{ summary_id: 'run', device_name: 'Forerunner 265' }],
      garmin_sleep: [{ summary_id: 'night' }],
      garmin_hrv: [],
      garmin_connection: null,
    });
    for (const [key, value] of Object.entries(modeled)) {
      if (!key.startsWith('garmin_') || key === 'garmin_credit' || value == null) continue;
      expect(value, key).toEqual(expect.objectContaining({ data_source: expect.any(String) }));
    }
    expect(modeled.garmin_hrv).toEqual({ data_source: 'Garmin', records: [] });
    expect(modeled.garmin_connection).toBeNull();
    expect(modeled.garmin_activities).toEqual({
      data_source: 'Garmin Forerunner 265',
      records: [{ summary_id: 'run', device_name: 'Forerunner 265', data_source: 'Garmin Forerunner 265' }],
    });
    expect(JSON.stringify(modeled)).not.toMatch(/train AI|not used to train/i);
    expect(readFileSync('supabase/functions/account-export/index.ts', 'utf8')).toContain('withGarminExportCredit');
    expect(readFileSync('src/data/demo-repository.ts', 'utf8')).toContain('withGarminExportCredit');
    expect(readFileSync('src/app/(main)/profile.tsx', 'utf8')).toContain('withGarminExportCredit');
  });

  it('notices stored Garmin summaries and ignores an empty link', () => {
    expect(garminContextHasReadings(emptyGarminReadings())).toBe(false);
    expect(garminContextHasReadings({
      ...emptyGarminReadings(),
      dailies: [{ calendarDate: '2026-12-01', restingHeartRateBpm: 58, averageHeartRateBpm: null, moderateMinutes: null, vigorousMinutes: null }],
    })).toBe(true);
  });
});
