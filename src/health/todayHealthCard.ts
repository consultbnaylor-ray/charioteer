import {
  APPLE_HEALTH_UNAVAILABLE,
  APPLE_HEALTH_WEB,
  appleHealthStatusLine,
  type AppleHealthAccess,
} from './connection';

/** One short sentence on the Today card. It says what IronFire reads from Apple Health. */
export const TODAY_HEALTH_LINE = 'IronFire reads your heart rate, steps, sleep and workouts from Apple Health to show your progress.';

/** Shown when this device has no Apple Health, such as an iPad without the Health app. */
export const TODAY_HEALTH_UNAVAILABLE_LINE = `${APPLE_HEALTH_UNAVAILABLE} Use IronFire on an iPhone to see your health data.`;

/** Link under the card. It opens Health Stats, where the full Apple Health card lives. */
export const TODAY_HEALTH_MORE = 'More about Apple Health';

export type TodayHealthAction = 'connect' | 'consent' | 'settings' | null;

export type TodayHealthView = {
  /** Status, such as "Apple Health: Not connected". */
  status: string;
  /** The one sentence under it. */
  line: string;
  /** Which button to show. Null means none. */
  action: TodayHealthAction;
};

/**
 * What the Today card says and offers. It is always shown, so Apple Health is visible from first use,
 * including on a device with no Health data. An unavailable Health is said plainly, not hidden.
 */
export function todayHealthView(input: {
  consent: boolean;
  ios: boolean;
  access: AppleHealthAccess | null;
  syncedAt: string | null;
}): TodayHealthView {
  const status = appleHealthStatusLine(input);
  if (!input.ios || input.access === 'web') return { status, line: APPLE_HEALTH_WEB, action: null };
  if (input.access === 'unavailable') return { status, line: TODAY_HEALTH_UNAVAILABLE_LINE, action: null };
  if (!input.consent) return { status, line: TODAY_HEALTH_LINE, action: 'consent' };
  if (input.access === 'denied') return { status, line: TODAY_HEALTH_LINE, action: 'settings' };
  if (input.access === 'connected') return { status, line: TODAY_HEALTH_LINE, action: null };
  return { status, line: TODAY_HEALTH_LINE, action: input.access === 'prompt' ? 'connect' : null };
}
