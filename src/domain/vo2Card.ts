/**
 * The one VO2 max card.
 * The figure is currentVo2Max: Garmin running VO2 max inside 60 days, otherwise
 * the latest Apple Health reading. The source pill follows the readings on the
 * chart, the same rule as the other health cards. No figure means the card stays hidden.
 */

import { cardSourceFromPoints, type CardSource } from '@/domain/cardSource';
import type { CurrentVo2 } from '@/domain/currentVo2';
import { VO2_GARMIN_PART, VO2_MEASURE_LINE } from '@/domain/vo2Estimate';
import { buildVo2HealthChart, type Vo2HealthChart, type Vo2HealthChartInput } from '@/domain/vo2HealthChart';

export type Vo2HealthCardSelection = {
  /** False when currentVo2Max has no reading. The card is not drawn. */
  show: boolean;
  figure: CurrentVo2 | null;
  /** Garmin, Apple Health, or both. Null when the card is hidden. */
  source: CardSource | null;
  chart: Vo2HealthChart;
};

export function vo2FigureText(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${text} ml/kg/min`;
}

/** Pill from the plotted readings, or from the chosen figure when none of those days are on the chart. */
export function vo2CardSource(
  figure: { source: 'garmin' | 'apple' } | null,
  points: readonly { value: number; source?: 'apple' | 'garmin' | null; empty?: boolean }[],
): CardSource | null {
  const fromPoints = cardSourceFromPoints(points);
  if (fromPoints) return fromPoints;
  if (figure?.source === 'garmin') return 'garmin';
  if (figure?.source === 'apple') return 'apple';
  return null;
}

export function selectVo2HealthCard(input: Vo2HealthChartInput): Vo2HealthCardSelection {
  const chart = buildVo2HealthChart(input);
  const figure = chart.latest;
  if (!figure) return { show: false, figure: null, source: null, chart };
  return { show: true, figure, source: vo2CardSource(figure, chart.points), chart };
}

/**
 * More Garmin Stats draws this chart in details-only mode.
 * A window with no Garmin reading stays hidden, the same rule as the other empty cards.
 */
export function showMoreGarminVo2Chart(input: { detailsOnly: boolean; readingCount: number }): boolean {
  return input.detailsOnly && input.readingCount > 0;
}

/**
 * One face note for the card. Apple and Garmin each get their own sentence.
 * A mixed card shows both, once each. The Apple sentence is not repeated.
 */
export function vo2CardFaceNote(source: CardSource | null): string {
  if (source === 'garmin') return VO2_GARMIN_PART;
  if (source === 'both') return `${VO2_MEASURE_LINE} ${VO2_GARMIN_PART}`;
  return VO2_MEASURE_LINE;
}
