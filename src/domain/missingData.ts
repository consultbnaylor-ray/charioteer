/**
 * Short "what to do" messages for data that is not showing.
 * One sentence on the card, numbered steps behind a collapsed "How to fix".
 *
 * HealthKit cannot tell a refused read from an empty one, so no Apple Health sentence
 * claims the permission is off. Each says it may be switched off, or nothing was recorded.
 */

import { GARMIN_CONNECT_BUTTON_LABEL, GARMIN_CONNECT_NAME } from '@/domain/garminBrand';
import { VO2_MEASURE_LINE } from '@/domain/vo2Estimate';

/** Ben-approved label for the collapsed steps (1 Dec 2026, 21:13 GMT). */
export const WHAT_TO_CHECK = 'Data missing? What to check';
export const REFRESH_NOW = 'Refresh now';

/** Apple Health is "stale" for this message after a day. The 15 minute tick is separate. */
export const APPLE_HEALTH_STALE_MS = 24 * 60 * 60 * 1000;

export type MissingNotice = {
  id: string;
  sentence: string;
  steps: readonly string[];
  /** Offer Refresh now beside the sentence. */
  refresh: boolean;
};

const PRIVACY_PATH = 'Open the Health app and tap your profile picture.';
const APPS_PATH = 'Tap Privacy, then Apps, then IronFire.';
const SETTINGS_ALT = 'Or open Settings > Health > Data Access & Devices > IronFire.';
const BACK = 'Back in IronFire, tap Refresh now.';

/** H1. Turn on a Health category. `data` is the name Health shows, such as Workouts. */
export function healthPermissionSteps(data: string): string[] {
  return [PRIVACY_PATH, APPS_PATH, `Turn on ${data}.`, SETTINGS_ALT, BACK];
}

/** H2. Workouts only. Nothing recorded means nothing to import. */
export const WORKOUT_RECORDED_STEPS: readonly string[] = [
  'Open the Health app > Browse > Activity > Workouts.',
  "If your run isn't there, IronFire can't import it.",
  'Next time, start Outdoor Run in the Workout app on your Apple Watch.',
];

/** G1. Garmin has not synced. */
export const GARMIN_SYNC_STEPS: readonly string[] = [
  `Open ${GARMIN_CONNECT_NAME}.`,
  'Check the device icon shows your watch is connected.',
  'Pull down to sync.',
  'In IronFire, tap Refresh now.',
];

/** G2. Garmin has not given IronFire permission. */
export const GARMIN_PERMISSION_STEPS: readonly string[] = [
  'In IronFire, tap Fix Garmin permissions, turn on every switch, then tap Allow.',
  'Or open Garmin Connect > More > Settings > Connected Apps > IronFire and turn on Activities and Daily Health Stats.',
];

/** G3. Connect or reconnect Garmin. */
export const GARMIN_CONNECT_STEPS: readonly string[] = [
  'In IronFire, open Health or You.',
  `Under ${GARMIN_CONNECT_NAME}, tap ${GARMIN_CONNECT_BUTTON_LABEL} and sign in.`,
  'Turn on Activities and Daily Health Stats, then tap Allow.',
  `Open ${GARMIN_CONNECT_NAME} and sync your watch, then tap Refresh now here.`,
];

function lowerFirst(title: string): string {
  // Keep VO2 max and similar. Lower-case a plain first word.
  if (title.length > 1 && /[A-Z0-9]/.test(title[1] ?? '')) return title;
  return title.charAt(0).toLowerCase() + title.slice(1);
}

/** What Health shows in its category list, for step 3 of H1. */
const HEALTH_CATEGORY: Record<string, string> = {
  HKWorkoutTypeIdentifier: 'Workouts',
  HKCategoryTypeIdentifierSleepAnalysis: 'Sleep',
  HKQuantityTypeIdentifierRestingHeartRate: 'Resting Heart Rate',
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: 'Heart Rate Variability',
  HKQuantityTypeIdentifierVO2Max: 'Cardio Fitness',
  HKQuantityTypeIdentifierBodyMass: 'Weight',
  HKQuantityTypeIdentifierStepCount: 'Steps',
};

/** One line for the thing a person has to record themselves. Existing in-app wording. */
const RECORD_STEP: Record<string, string> = {
  HKCategoryTypeIdentifierSleepAnalysis: 'No recent night recorded. Wear Apple Watch to bed.',
  HKQuantityTypeIdentifierRestingHeartRate: 'Wear Apple Watch while you are still.',
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: 'Wear Apple Watch overnight.',
  HKQuantityTypeIdentifierVO2Max: VO2_MEASURE_LINE,
  HKQuantityTypeIdentifierBodyMass: 'Use a scale in Health, or log weight on Weight and waist.',
  HKQuantityTypeIdentifierStepCount: 'Carry your iPhone or wear Apple Watch.',
};

export function healthCategoryName(type: string, title: string): string {
  return HEALTH_CATEGORY[type] ?? title;
}

/** B1 to B9. One sentence, covering both "switched off" and "nothing recorded". */
export function healthGapSentence(type: string, title: string): string {
  if (type === 'HKWorkoutTypeIdentifier') {
    return 'No workouts were found in Apple Health. They may be switched off for IronFire, or none was recorded.';
  }
  return `No ${lowerFirst(title)} was found in Apple Health. It may be switched off for IronFire, or none was recorded.`;
}

export function healthGapNotice(type: string, title: string): MissingNotice {
  const data = healthCategoryName(type, title);
  if (type === 'HKWorkoutTypeIdentifier') {
    return {
      id: 'B1',
      sentence: healthGapSentence(type, title),
      steps: [...healthPermissionSteps(data), ...WORKOUT_RECORDED_STEPS],
      refresh: true,
    };
  }
  const record = RECORD_STEP[type];
  return {
    id: `B:${type}`,
    sentence: healthGapSentence(type, title),
    steps: record ? [...healthPermissionSteps(data), record] : healthPermissionSteps(data),
    refresh: true,
  };
}

const RESTING = 'HKQuantityTypeIdentifierRestingHeartRate';
const HRV = 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN';

/** B3 and B4 together read as one card (B5). Order follows the report. */
export function healthGapNotices(gaps: readonly { type: string; title: string }[]): MissingNotice[] {
  const both = gaps.some((gap) => gap.type === RESTING) && gaps.some((gap) => gap.type === HRV);
  const notices: MissingNotice[] = [];
  let heart = false;
  for (const gap of gaps) {
    if (both && (gap.type === RESTING || gap.type === HRV)) {
      if (heart) continue;
      heart = true;
      notices.push({
        id: 'B5',
        sentence: 'No heart or HRV readings were found in Apple Health. They may be switched off in Apple Health for IronFire, or none were recorded. Check Apple Health Privacy and Sharing Settings.',
        steps: [...healthPermissionSteps('Resting Heart Rate and Heart Rate Variability'), 'Wear Apple Watch, including overnight.'],
        refresh: true,
      });
      continue;
    }
    notices.push(healthGapNotice(gap.type, gap.title));
  }
  return notices;
}

export type AppleStateInput = {
  consent: boolean;
  ios: boolean;
  /** Mirrors `AppleHealthAccess`. Null while the phone is still checking. */
  access: 'prompt' | 'connected' | 'denied' | 'unavailable' | 'web' | null;
  syncedAt: string | null;
  now: number;
};

/** A1 to A5. These come before any per-reading message. Null means Apple Health itself is fine. */
export function appleStateNotice(input: AppleStateInput): MissingNotice | null {
  if (!input.consent) {
    return {
      id: 'A1',
      sentence: "Health data is off, so IronFire isn't keeping your readings.",
      steps: [
        'Open You > Privacy & consent.',
        'Turn on health data and save.',
        'Back on Health Stats, connect Apple Health if asked.',
      ],
      refresh: false,
    };
  }
  if (!input.ios || input.access === 'web') {
    return {
      id: 'A4',
      sentence: 'Apple Health connects in the iPhone app.',
      steps: [
        'Open IronFire on your iPhone.',
        'Connect Apple Health there.',
        'You can still log readings by hand here.',
      ],
      refresh: false,
    };
  }
  if (input.access === 'unavailable') {
    return {
      id: 'A5',
      sentence: "Apple Health isn't available on this device.",
      steps: ['Use an iPhone with the Health app.', 'Open IronFire there and connect Apple Health.'],
      refresh: false,
    };
  }
  if (input.access === 'denied') {
    return {
      id: 'A3',
      sentence: "Apple Health didn't finish the permission request.",
      steps: healthPermissionSteps('the categories you want'),
      refresh: true,
    };
  }
  if (input.access === 'prompt') {
    return {
      id: 'A2',
      sentence: "Apple Health isn't connected yet.",
      steps: [
        'Tap Connect Apple Health.',
        'Turn on the categories you want IronFire to read, then tap Allow.',
        "If the sheet doesn't appear, open the Health app > profile picture > Privacy > Apps > IronFire.",
      ],
      refresh: false,
    };
  }
  return null;
}

/** A6. Connected, but the last read was a day or more ago. A read never done stays quiet here. */
export function appleStaleNotice(input: AppleStateInput): MissingNotice | null {
  if (!input.consent || !input.ios || input.access !== 'connected' || !input.syncedAt) return null;
  const at = Date.parse(input.syncedAt);
  if (!Number.isFinite(at) || input.now - at < APPLE_HEALTH_STALE_MS) return null;
  return {
    id: 'A6',
    sentence: "Apple Health hasn't been checked recently.",
    steps: [
      "Make sure you're on the iPhone with your Health data.",
      'Tap Refresh now.',
      'If readings are still missing, open the Health app > profile picture > Privacy > Apps > IronFire.',
    ],
    refresh: true,
  };
}

export type GarminInput = {
  connected: boolean;
  needsPermissions: boolean;
  lastPushAt: string | null;
  dailyCount: number;
  activityCount: number;
};

/** True when Garmin ever sent anything. Tells "never connected" from "was connected". */
export function garminHasHistory(input: Pick<GarminInput, 'lastPushAt' | 'dailyCount' | 'activityCount'>): boolean {
  return input.lastPushAt != null || input.dailyCount > 0 || input.activityCount > 0;
}

/**
 * C1 to C4 and C7. Permissions come before waiting or "no activities".
 * The 12 hour sync card (C5), the 3 hour nudge (C6), past-activity (C8) and refresh failure (C9)
 * already have their own lines on the refresh bar.
 */
export function garminNotice(input: GarminInput, options: { wantActivities?: boolean } = {}): MissingNotice | null {
  if (!input.connected) {
    if (garminHasHistory(input)) {
      return {
        id: 'C2',
        sentence: 'The Garmin link is no longer active. Reconnect to get new data.',
        steps: GARMIN_CONNECT_STEPS,
        refresh: true,
      };
    }
    return {
      id: 'C1',
      sentence: "Garmin isn't connected, so your Garmin workouts won't appear.",
      steps: GARMIN_CONNECT_STEPS,
      refresh: true,
    };
  }
  if (input.needsPermissions) {
    return {
      id: 'C3',
      sentence: "Garmin is connected, but IronFire doesn't have permission for Activities and Daily Health Stats.",
      steps: GARMIN_PERMISSION_STEPS,
      refresh: true,
    };
  }
  if (!input.lastPushAt) {
    return {
      id: 'C4',
      sentence: 'Garmin is connected. IronFire is still waiting for the first data.',
      steps: GARMIN_SYNC_STEPS,
      refresh: true,
    };
  }
  if (options.wantActivities && input.activityCount === 0 && input.dailyCount > 0) {
    return {
      id: 'C7',
      sentence: 'No Garmin activities have arrived. Record one on your watch, or check Activities is allowed.',
      steps: [
        'In Garmin Connect, check the activity is there.',
        "If it isn't, record it on your watch, then sync.",
        'If it is, open More > Settings > Connected Apps > IronFire and turn on Activities.',
        'In IronFire, tap Refresh now.',
      ],
      refresh: true,
    };
  }
  return null;
}

/** Garmin messages the refresh bar does not already show. C1 stays off Apple-only screens. */
export function garminLinkNotice(input: GarminInput, options: { wantActivities?: boolean; showNever?: boolean } = {}): MissingNotice | null {
  const notice = garminNotice(input, options);
  if (!notice) return null;
  if (notice.id === 'C1' && !options.showNever) return null;
  // C3 is the existing permission card. C4 is already the refresh bar clock.
  if (notice.id === 'C3' || notice.id === 'C4') return null;
  return notice;
}

export type WorkoutsEmptyInput = {
  consent: boolean;
  ios: boolean;
  /** The Health visibility report is ready. Null while loading, so nothing flashes. */
  healthReady: boolean;
  /** Apple Health is on and workouts really are empty. */
  appleAccess: AppleStateInput['access'];
  garmin: GarminInput;
  workoutCount: number;
  now: number;
};

/**
 * What the empty Workouts screen says. Apple first, then Garmin.
 * Precedence: consent, web or unavailable, not connected, then "no workouts found".
 */
export function workoutsEmptyNotices(input: WorkoutsEmptyInput): MissingNotice[] {
  if (input.workoutCount > 0) return [];
  const notices: MissingNotice[] = [];
  const apple = appleStateNotice({
    consent: input.consent,
    ios: input.ios,
    access: input.appleAccess,
    syncedAt: null,
    now: input.now,
  });
  if (apple) {
    notices.push(apple);
  } else if (input.healthReady) {
    notices.push(healthGapNotice('HKWorkoutTypeIdentifier', 'Workouts'));
  }
  const garmin = garminLinkNotice(input.garmin, { wantActivities: true });
  if (garmin) notices.push(garmin);
  return notices;
}
