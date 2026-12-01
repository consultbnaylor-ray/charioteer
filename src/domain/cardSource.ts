/**
 * Short source labels for health and stats cards.
 * All of these strings are NOT APPROVED until Ben signs them off.
 */

export type CardSource = 'apple' | 'garmin' | 'both' | 'manual';

/** NOT APPROVED */
export const SOURCE_APPLE = 'Apple Health';

/** NOT APPROVED */
export const SOURCE_GARMIN = 'Garmin';

/** NOT APPROVED */
export const SOURCE_BOTH = 'Apple Health + Garmin';

/** NOT APPROVED. Waist and other figures typed in the app. */
export const SOURCE_MANUAL = 'Logged in IronFire';

/** NOT APPROVED */
export const EMPTY_APPLE = 'No Apple Health readings yet';

/** NOT APPROVED */
export const EMPTY_GARMIN = 'No Garmin readings yet';

/** NOT APPROVED */
export const EMPTY_BOTH = 'No Apple Health or Garmin readings yet';

/** NOT APPROVED */
export const EMPTY_MANUAL = 'No readings logged yet';

export function sourceLabel(source: CardSource): string {
  if (source === 'garmin') return SOURCE_GARMIN;
  if (source === 'both') return SOURCE_BOTH;
  if (source === 'manual') return SOURCE_MANUAL;
  return SOURCE_APPLE;
}

export function emptyReadingsLine(source: CardSource): string {
  if (source === 'garmin') return EMPTY_GARMIN;
  if (source === 'both') return EMPTY_BOTH;
  if (source === 'manual') return EMPTY_MANUAL;
  return EMPTY_APPLE;
}

/** Which sources actually have a value in the window. Days with no reading are ignored. */
export function cardSourceFromPoints(
  points: readonly { value: number; source?: 'apple' | 'garmin' | null; empty?: boolean }[],
): CardSource | null {
  let apple = false;
  let garmin = false;
  for (const point of points) {
    if (point.empty === true || point.source == null || !Number.isFinite(point.value)) continue;
    if (!(point.value > 0)) continue;
    if (point.source === 'apple') apple = true;
    if (point.source === 'garmin') garmin = true;
  }
  if (apple && garmin) return 'both';
  if (garmin) return 'garmin';
  if (apple) return 'apple';
  return null;
}

/**
 * Resolve the heading source: an explicit source wins when the window is empty,
 * otherwise the days on screen decide (so a mixed week is labelled as both).
 */
export function resolvedCardSource(
  explicit: CardSource | null | undefined,
  points: readonly { value: number; source?: 'apple' | 'garmin' | null; empty?: boolean }[] = [],
): CardSource {
  return cardSourceFromPoints(points) ?? explicit ?? 'apple';
}

export type HrvCardFace = 'chart' | 'empty' | 'hide';

/**
 * Garmin overnight HRV and Apple Health SDNN are different measures, so both
 * cards stay when they have readings. An empty twin is hidden, so a full
 * Garmin card is not followed by an empty Apple box (the case Ben circled).
 */
export function hrvCardsToShow(input: {
  garminHasReadings: boolean;
  garminConnectedEmpty: boolean;
  appleHasReadings: boolean;
  appleHasSamples: boolean;
}): { garmin: HrvCardFace; apple: HrvCardFace } {
  const garmin: HrvCardFace = input.garminHasReadings
    ? 'chart'
    : input.garminConnectedEmpty && !input.appleHasReadings
      ? 'empty'
      : 'hide';
  const apple: HrvCardFace = input.appleHasReadings
    ? 'chart'
    : input.appleHasSamples && !input.garminHasReadings
      ? 'empty'
      : 'hide';
  return { garmin, apple };
}

/** Default source for a HealthStatBoard tile. Some builders override this. */
export function healthStatDataSource(id: string): CardSource {
  if (id === 'waist') return 'manual';
  if (
    id === 'steps'
    || id === 'resting_heart_rate'
    || id === 'vo2_max'
    || id === 'weekly_active_minutes'
    || id === 'active_energy'
  ) {
    return 'both';
  }
  return 'apple';
}
