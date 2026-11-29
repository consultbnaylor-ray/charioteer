/**
 * VO2 max chart for Health Stats.
 * VO2 max only updates after some workouts, so the chart looks back at least
 * 90 days, or the selected period when that is longer. A day with a Garmin
 * running VO2 max uses that; Apple Health fills days Garmin has none. The
 * latest figure is the same pick the rest of the app uses: Garmin within 60
 * days, otherwise the latest Apple Health reading.
 */

import { currentVo2Max } from '@/domain/currentVo2';
import type { DailyActivityPoint } from '@/domain/dailyActivity';
import { chartVo2Readings } from '@/domain/goalProgress';
import { chartDays } from '@/domain/workoutDay';

export const VO2_CHART_MIN_DAYS = 90;
/** When nothing falls inside 90 days, the view stretches back to the latest reading, up to a year. */
export const VO2_CHART_MAX_DAYS = 365;

/** Shown with the Garmin steps when there is no VO2 max from either source. */
export const VO2_NO_READINGS_LEAD = 'No VO2 max yet from Garmin or Apple Health.';
export const VO2_APPLE_STEP = 'Or, with an Apple Watch, do an outdoor walk, run or hike of at least 20 minutes, and allow VO2 max (Cardio Fitness) in Apple Health for Charioteer.';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type Vo2HealthChartInput = {
  endDay: string;
  periodDays: number;
  /** Garmin user metrics. Running VO2 max only. */
  garmin: readonly { calendarDate: string; vo2Max: number | null }[];
  /** Apple Health rows, plus merged Garmin rows marked merged:vo2_max:. Other kinds are ignored. */
  samples: readonly { id?: string | null; kind?: string; recordedOn: string; value: number }[];
};

export type Vo2HealthChart = {
  days: number;
  points: DailyActivityPoint[];
  /** Readings inside the shown days. */
  readingCount: number;
  latest: { value: number; day: string; source: 'garmin' | 'apple' } | null;
  /** Card-face caption. Null when there is no VO2 max at all. */
  caption: string | null;
  sourceLine: string | null;
};

export function buildVo2HealthChart(input: Vo2HealthChartInput): Vo2HealthChart {
  const vo2Samples = input.samples.filter((row) => row.kind == null || row.kind === 'vo2_max');
  const garmin = input.garmin.map((row) => ({ day: row.calendarDate.slice(0, 10), value: row.vo2Max }));
  const readings = chartVo2Readings({ apple: vo2Samples, garmin });
  const base = Math.max(VO2_CHART_MIN_DAYS, Math.floor(input.periodDays));
  const newest = readings.points.filter((point) => point.day <= input.endDay).at(-1)?.day ?? null;
  const reach = newest ? daysBetween(newest, input.endDay) + 1 : 0;
  const days = reach > base ? Math.min(VO2_CHART_MAX_DAYS, reach) : base;
  const byDay = new Map(readings.points.map((point) => [point.day, point]));
  const shown = chartDays(input.endDay, days);
  let readingCount = 0;
  const points: DailyActivityPoint[] = shown.map((day) => {
    const point = byDay.get(day);
    if (!point) return { day, value: 0, source: null, empty: true, label: `No VO2 max reading, ${shortDay(day)}` };
    readingCount += 1;
    return {
      day,
      value: point.value,
      source: point.source,
      empty: false,
      label: `VO2 max, ${shortDay(day)}: ${figure(point.value)} ml/kg/min (${sourceName(point.source)})`,
    };
  });
  const latest = currentVo2Max({ today: input.endDay, garmin, samples: vo2Samples });
  const caption = latest ? captionFor(days, input.periodDays, readingCount, latest, input.endDay) : null;
  return { days, points, readingCount, latest, caption, sourceLine: readings.sourceLabel };
}

function captionFor(
  days: number,
  periodDays: number,
  readingCount: number,
  latest: { value: number; day: string; source: 'garmin' | 'apple' },
  endDay: string,
): string {
  const latestLine = `Latest ${figure(latest.value)} ml/kg/min on ${shortDay(latest.day, endDay)} (${sourceName(latest.source)}).`;
  const span = days > periodDays
    ? `Showing the last ${days} days, not just the selected period, because VO2 max only updates after some workouts.`
    : `Showing the last ${days} days.`;
  const count = readingCount === 0
    ? `No reading in those ${days} days.`
    : `${readingCount} ${readingCount === 1 ? 'reading' : 'readings'} in that time.`;
  return `${latestLine} ${span} ${count}`;
}

function daysBetween(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / 86_400_000);
}

function sourceName(source: 'garmin' | 'apple'): string {
  return source === 'garmin' ? 'Garmin' : 'Apple Health';
}

function figure(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function shortDay(iso: string, endDay?: string): string {
  const [year, month, date] = iso.split('-').map(Number);
  const text = `${date ?? 1} ${MONTHS[(month ?? 1) - 1] ?? ''}`.trim();
  if (endDay && iso.slice(0, 4) !== endDay.slice(0, 4)) return `${text} ${year}`;
  return text;
}
