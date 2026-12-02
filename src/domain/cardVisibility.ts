/**
 * When a health or stats card should appear. Empty boxes are hidden; the
 * approved missing-data notice covers a category with no readings.
 */

/** A shared Apple Health / Garmin chart is shown only when it has a reading. */
export function showSharedChart(hasReadings: boolean): boolean {
  return hasReadings;
}

/**
 * Garmin-only cards (floors, fitness age, overnight HRV, More Garmin Stats
 * details) stay off when Garmin is not connected, and stay off when empty.
 */
export function showGarminOnlyChart(connected: boolean, hasReadings: boolean): boolean {
  return connected && hasReadings;
}

/** Apple-only charts (Apple Health SDNN HRV) are shown only when they have a reading. */
export function showAppleOnlyChart(hasReadings: boolean): boolean {
  return hasReadings;
}

/** The Health Stats link into More Garmin Stats. One entry, only while connected. */
export function showMoreGarminStatsEntry(connected: boolean): boolean {
  return connected;
}

/** More Garmin Stats: C1/G3 connect prompt when unlinked, charts only when linked. */
export function moreGarminStatsMode(connected: boolean): 'connect' | 'charts' {
  return connected ? 'charts' : 'connect';
}
