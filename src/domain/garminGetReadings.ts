/**
 * What to do when a More Garmin Stats card has no readings.
 *
 * Every card on that screen is filled only from Garmin's Health API, after the
 * watch, cuff or scale syncs through Garmin Connect. Charioteer does not read
 * Apple Health blood pressure or temperature, so no step here points at Apple Health.
 *
 * Device facts:
 * - Skin temperature needs an Elevate 5 sensor (Venu 3, fēnix 8, Forerunner 570/970 and similar).
 *   The vívoactive 6 manual has no skin temperature feature.
 * - No Garmin watch measures blood pressure. Readings come from the Index BPM cuff or a
 *   reading added by hand in Garmin Connect.
 */

export const GET_READINGS_HEADING = 'To get readings';

export const OPEN_GARMIN_CONNECT = 'Open Garmin Connect';

const SYNC = 'Then open Garmin Connect so it syncs.';

const BODY_BATTERY = [
  'Wear your Garmin day and night. Body Battery needs a night of sleep on the watch first.',
  SYNC,
] as const;

const SLEEP = [
  'Wear your Garmin to bed.',
  'In the morning, open Garmin Connect so the night syncs.',
] as const;

export const GARMIN_GET_READINGS: Readonly<Record<string, readonly string[]>> = {
  stress: ['Wear your Garmin during the day.', SYNC],
  body_battery_charged: BODY_BATTERY,
  body_battery_drained: BODY_BATTERY,
  body_battery_highest: BODY_BATTERY,
  body_battery_lowest: BODY_BATTERY,
  sleep_score: SLEEP,
  sleep_duration: SLEEP,
  respiration: ['Wear your Garmin overnight.', SYNC],
  pulse_ox: [
    'On your watch, set Pulse Ox to During Sleep or All Day in its health settings.',
    'Wear it overnight.',
    SYNC,
  ],
  hrv: ['Wear your Garmin to bed. HRV needs a watch with HRV Status.', 'In the morning, open Garmin Connect so the night syncs.'],
  vo2: [
    'Record an outdoor run of at least 10 minutes on your Garmin, with GPS and wrist heart rate on.',
    SYNC,
  ],
  fitness_age: [
    'Set your age, sex, height and weight in Garmin Connect.',
    'Record an outdoor run on your Garmin so it can work out VO2 max.',
    SYNC,
  ],
  skin_temp: [
    'Use a Garmin that reads skin temperature, such as Venu 3, fēnix 8 or Forerunner 570/970. vívoactive watches cannot.',
    'Wear it overnight.',
    SYNC,
    'Charioteer does not read Apple Watch temperature.',
  ],
  blood_pressure: [
    'Take a reading on a Garmin Index BPM cuff, or add one by hand in Garmin Connect under Health Stats > Blood Pressure.',
    SYNC,
    'Garmin watches do not measure blood pressure. Charioteer does not read blood pressure from Apple Health.',
  ],
  diastolic: [
    'Take a reading on a Garmin Index BPM cuff, or add one by hand in Garmin Connect under Health Stats > Blood Pressure.',
    SYNC,
  ],
  body_fat: [
    'Weigh yourself on a Garmin Index smart scale, or add weight and body fat by hand in Garmin Connect.',
    SYNC,
  ],
  bmi: [
    'Set your height in Garmin Connect.',
    'Weigh yourself on a Garmin Index smart scale, or add your weight by hand in Garmin Connect.',
    SYNC,
  ],
  snapshot_heart: [
    'On your watch, start a Health Snapshot and sit still for the 2 minutes it takes.',
    SYNC,
  ],
  epoch_minutes: ['Wear your Garmin through the day.', SYNC],
  move_iq: [
    'Turn on Move IQ in your watch settings in Garmin Connect.',
    'Walk or move for 10 minutes or more without starting an activity.',
    SYNC,
  ],
  activity_detail: ['Record an activity on your Garmin.', SYNC],
};

/** Steps for an empty Garmin card, or an empty list for an id with no advice. */
export function garminGetReadingSteps(id: string): readonly string[] {
  return GARMIN_GET_READINGS[id] ?? [];
}
