import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  appleStaleNotice,
  appleStateNotice,
  garminLinkNotice,
  garminNotice,
  healthGapNotice,
  healthGapNotices,
  healthPermissionSteps,
  WHAT_TO_CHECK,
  workoutsEmptyNotices,
  WORKOUT_RECORDED_STEPS,
  GARMIN_SYNC_STEPS,
  GARMIN_PERMISSION_STEPS,
  GARMIN_CONNECT_STEPS,
} from './missingData';

const now = Date.parse('2026-12-02T12:00:00Z');
const apple = { consent: true, ios: true, access: 'connected' as const, syncedAt: new Date(now - 60_000).toISOString(), now };
const garmin = { connected: true, needsPermissions: false, lastPushAt: '2026-12-02T10:00:00Z', dailyCount: 3, activityCount: 2 };

describe('missing data messages', () => {
  it('uses the Ben-approved collapsed label', () => {
    expect(WHAT_TO_CHECK).toBe('Data missing? What to check');
    const card = readFileSync('src/ui/MissingDataNotice.tsx', 'utf8');
    expect(card).toContain('WHAT_TO_CHECK');
    expect(card).toContain('useState(false)');
    expect(card).not.toContain('How to fix');
  });

  it('keeps the approved Apple Health steps', () => {
    expect(healthPermissionSteps('Workouts')).toEqual([
      'Open the Health app and tap your profile picture.',
      'Tap Privacy, then Apps, then IronFire.',
      'Turn on Workouts.',
      'Or open Settings > Health > Data Access & Devices > IronFire.',
      'Back in IronFire, tap Refresh now.',
    ]);
    expect([...WORKOUT_RECORDED_STEPS]).toEqual([
      'Open the Health app > Browse > Activity > Workouts.',
      "If your run isn't there, IronFire can't import it.",
      'Next time, start Outdoor Run in the Workout app on your Apple Watch.',
    ]);
  });

  it('keeps the approved Garmin steps', () => {
    expect([...GARMIN_SYNC_STEPS]).toEqual([
      'Open Garmin Connect™.',
      'Check the device icon shows your watch is connected.',
      'Pull down to sync.',
      'In IronFire, tap Refresh now.',
    ]);
    expect(GARMIN_PERMISSION_STEPS[0]).toContain('Fix Garmin permissions');
    expect(GARMIN_PERMISSION_STEPS[1]).toContain('More > Settings > Connected Apps > IronFire');
    expect(GARMIN_CONNECT_STEPS.join(' ')).toContain('Connect to Garmin Connect™');
  });

  it('says no workouts were found, and covers both "switched off" and "none recorded"', () => {
    const notice = healthGapNotice('HKWorkoutTypeIdentifier', 'Workouts');
    expect(notice.id).toBe('B1');
    expect(notice.sentence).toBe('No workouts were found in Apple Health. They may be switched off for IronFire, or none was recorded.');
    expect(notice.refresh).toBe(true);
    expect(notice.steps.join('\n')).toContain('Turn on Workouts.');
    expect(notice.steps.join('\n')).toContain('Outdoor Run');
    expect(notice.sentence).not.toMatch(/not permitted|denied/i);
  });

  it('writes one short sentence for each other reading, and joins heart and HRV', () => {
    expect(healthGapNotice('HKCategoryTypeIdentifierSleepAnalysis', 'Sleep').sentence).toBe(
      'No sleep was found in Apple Health. It may be switched off for IronFire, or none was recorded.',
    );
    expect(healthGapNotice('HKQuantityTypeIdentifierVO2Max', 'VO2 max').sentence).toContain('No VO2 max was found');
    expect(healthGapNotice('HKQuantityTypeIdentifierVO2Max', 'VO2 max').steps.join('\n')).toContain('Apple Watch updates VO2 max after an outdoor walk, run or hike of about 20 minutes or more, recorded as a workout with GPS and heart rate.');
    expect(healthGapNotice('HKQuantityTypeIdentifierVO2Max', 'VO2 max').steps.join('\n')).not.toMatch(/walk does not/i);
    const joined = healthGapNotices([
      { type: 'HKQuantityTypeIdentifierRestingHeartRate', title: 'Resting heart rate' },
      { type: 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN', title: 'Heart rate variability' },
      { type: 'HKCategoryTypeIdentifierSleepAnalysis', title: 'Sleep' },
    ]);
    expect(joined[0].sentence).toBe(
      'No heart or HRV readings were found in Apple Health. They may be switched off in Apple Health for IronFire, or none were recorded. Check Apple Health Privacy and Sharing Settings.',
    );
    expect(joined.map((row) => row.id)).toEqual(['B5', 'B:HKCategoryTypeIdentifierSleepAnalysis']);
  });

  it('puts consent, web, unavailable, then not connected before any reading', () => {
    expect(appleStateNotice({ ...apple, consent: false })?.id).toBe('A1');
    expect(appleStateNotice({ ...apple, consent: false, access: 'denied' })?.id).toBe('A1');
    expect(appleStateNotice({ ...apple, ios: false, access: 'web' })?.id).toBe('A4');
    expect(appleStateNotice({ ...apple, access: 'unavailable' })?.id).toBe('A5');
    expect(appleStateNotice({ ...apple, access: 'denied' })?.id).toBe('A3');
    expect(appleStateNotice({ ...apple, access: 'prompt' })?.id).toBe('A2');
    expect(appleStateNotice({ ...apple, access: null })).toBeNull();
    expect(appleStateNotice(apple)).toBeNull();
  });

  it('flags a read a day old, and stays quiet inside the day or before any read', () => {
    expect(appleStaleNotice({ ...apple, syncedAt: new Date(now - 25 * 3600_000).toISOString() })?.id).toBe('A6');
    expect(appleStaleNotice({ ...apple, syncedAt: new Date(now - 23 * 3600_000).toISOString() })).toBeNull();
    expect(appleStaleNotice({ ...apple, syncedAt: null })).toBeNull();
    expect(appleStaleNotice({ ...apple, access: 'prompt', syncedAt: new Date(now - 48 * 3600_000).toISOString() })).toBeNull();
  });

  it('names the Garmin state in order: link, permissions, first data, no activities', () => {
    expect(garminNotice({ ...garmin, connected: false, lastPushAt: null, dailyCount: 0, activityCount: 0 })?.id).toBe('C1');
    expect(garminNotice({ ...garmin, connected: false })?.id).toBe('C2');
    expect(garminNotice({ ...garmin, needsPermissions: true })?.id).toBe('C3');
    expect(garminNotice({ ...garmin, lastPushAt: null })?.id).toBe('C4');
    expect(garminNotice({ ...garmin, activityCount: 0 }, { wantActivities: true })?.id).toBe('C7');
    expect(garminNotice({ ...garmin, activityCount: 0 })).toBeNull();
    expect(garminNotice(garmin, { wantActivities: true })).toBeNull();
  });

  it('keeps Garmin off Apple-only screens, and leaves permissions and first data to the refresh bar', () => {
    const never = { ...garmin, connected: false, lastPushAt: null, dailyCount: 0, activityCount: 0 };
    expect(garminLinkNotice(never)).toBeNull();
    expect(garminLinkNotice(never, { showNever: true })?.id).toBe('C1');
    expect(garminLinkNotice({ ...garmin, connected: false })?.id).toBe('C2');
    expect(garminLinkNotice({ ...garmin, needsPermissions: true })).toBeNull();
    expect(garminLinkNotice({ ...garmin, lastPushAt: null })).toBeNull();
  });

  it('empty Workouts: Apple first, then Garmin, and nothing while Health is loading', () => {
    const input = { consent: true, ios: true, healthReady: true, appleAccess: 'connected' as const, garmin, workoutCount: 0, now };
    expect(workoutsEmptyNotices(input).map((row) => row.id)).toEqual(['B1']);
    expect(workoutsEmptyNotices({ ...input, workoutCount: 2 })).toEqual([]);
    expect(workoutsEmptyNotices({ ...input, healthReady: false, appleAccess: null })).toEqual([]);
    expect(workoutsEmptyNotices({ ...input, consent: false }).map((row) => row.id)).toEqual(['A1']);
    expect(workoutsEmptyNotices({ ...input, appleAccess: 'prompt' }).map((row) => row.id)).toEqual(['A2']);
    expect(workoutsEmptyNotices({ ...input, garmin: { ...garmin, connected: false } }).map((row) => row.id)).toEqual(['B1', 'C2']);
    expect(workoutsEmptyNotices({ ...input, garmin: { ...garmin, activityCount: 0 } }).map((row) => row.id)).toEqual(['B1', 'C7']);
  });

  it('is wired on Health Stats, Workouts and More Garmin Stats, with every set of steps collapsed', () => {
    const health = readFileSync('src/app/(main)/health.tsx', 'utf8');
    const workouts = readFileSync('src/app/(main)/workouts.tsx', 'utf8');
    const stats = readFileSync('src/app/(main)/garmin-stats.tsx', 'utf8');
    const card = readFileSync('src/ui/AppleHealthCard.tsx', 'utf8');
    expect(health).toContain('<GarminLinkNotice');
    expect(health).toContain('onRefresh={() => void manual.run()}');
    expect(workouts).toContain('workoutsEmptyNotices');
    expect(stats).toContain('<GarminLinkNotice readings={readings} showNever />');
    expect(card).toContain('appleStateNotice');
    expect(card).toContain('appleStaleNotice');
    expect(card).toContain('healthGapNotices');
  });

  it('logs no location or secrets', () => {
    const files = ['src/domain/missingData.ts', 'src/ui/MissingDataNotice.tsx', 'src/ui/GarminLinkNotice.tsx'];
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).not.toMatch(/console\.|latitude|longitude|coords|token|secret|password/i);
    }
  });
});
