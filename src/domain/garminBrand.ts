/**
 * Garmin attribution copy for the app.
 *
 * OFFICIAL lines are Garmin's own sample text from the Developer API Brand
 * Guidelines (V 6.30.2025), or the required "Garmin" / "Garmin [device model]"
 * form. They are not waiting on approval.
 *
 * PENDING BEN APPROVAL
 * Every other user-facing string in this file is waiting for Ben.
 * Do not treat it as approved copy.
 */

import {
  GARMIN_CHART_SENTENCE,
  garminAttributionLabel,
} from '../../supabase/functions/_shared/garmin';

export {
  GARMIN_CHART_SENTENCE,
  GARMIN_INSIGHTS_SENTENCE,
  garminAttributionLabel,
  garminDataSource,
} from '../../supabase/functions/_shared/garmin';

/** OFFICIAL product name. Do not abbreviate or drop the mark. */
export const GARMIN_CONNECT_NAME = 'Garmin Connect™';

/** OFFICIAL product name. */
export const BODY_BATTERY_NAME = 'Body Battery™';

/**
 * PENDING BEN APPROVAL
 * Mixed-source charts. Garmin's sample sentence is the all-Garmin line.
 * This one says the chart is only partly from Garmin devices.
 */
export const GARMIN_MIXED_CHART_SENTENCE =
  'This chart was created in part using data provided by Garmin devices.';

/** PENDING BEN APPROVAL. Connect button on Health, onboarding, and You. */
export const GARMIN_CONNECT_BUTTON_LABEL = 'Connect to Garmin Connect™';

/** PENDING BEN APPROVAL. HRV card title. The Garmin tag sits beside it. */
export const OVERNIGHT_HRV_TITLE = 'Overnight HRV';

/** PENDING BEN APPROVAL. Separate label beside the Garmin tag on a mixed card. */
export const APPLE_HEALTH_SOURCE_LABEL = 'Apple Health';

/** PENDING BEN APPROVAL. Minute chart explanation. It does not name Garmin. */
export const MINUTE_TYPE_PLAIN = 'Plain minutes, not doubled.';

/** PENDING BEN APPROVAL. Screen reader name for the tag and model. */
export function garminAttributionAccessibilityLabel(model: string | null | undefined): string {
  return `Data from ${garminAttributionLabel(model)}`;
}

/** The chart sentence under a heading. Apple-only charts do not use Garmin's sentence. */
export function chartAttributionSentence(
  source: 'apple' | 'garmin' | 'both' | 'manual' | null | undefined,
): string | null {
  if (source === 'garmin') return GARMIN_CHART_SENTENCE;
  if (source === 'both') return GARMIN_MIXED_CHART_SENTENCE;
  return null;
}
