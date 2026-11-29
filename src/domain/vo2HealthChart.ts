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
import { cardioAgeBand, publishedCardioBand } from '@/domain/fitnessSnapshot';
import type { NutritionSex } from '@/domain/nutrition';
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

export const VO2_WHAT_LINE = 'VO2 max estimates how much oxygen your body can use at full effort, in ml/kg/min. Higher usually means fitter heart and lungs.';
export const VO2_RAISE_LINE = 'It tends to rise with regular easy zone 2 sessions plus some interval training. Garmin updates it after outdoor runs or walks with GPS and heart rate.';
export const VO2_DIFFER_LINE = 'Garmin and Apple Watch work it out differently, so their figures can differ by a few points.';
export const VO2_CLOSING_LINE = 'This is an approximation. Not medical advice.';
export const VO2_SET_PROFILE_LINE = 'Set your age and sex in your profile to see how this compares with people of your age and sex.';

/** "What this data means" for the Health Stats VO2 max chart, from the person's own readings. */
export function vo2MeaningLines(input: { chart: Vo2HealthChart; age: number | null; sex: NutritionSex | null }): string[] {
  const latest = input.chart.latest;
  if (!latest) return [];
  const lines = [VO2_WHAT_LINE];
  lines.push(ratingLine(latest.value, input.age, input.sex));
  const trend = trendLine(input.chart);
  if (trend) lines.push(trend);
  lines.push(VO2_RAISE_LINE);
  lines.push(sourceLine(input.chart));
  lines.push(VO2_DIFFER_LINE);
  lines.push(VO2_CLOSING_LINE);
  return lines;
}

function ratingLine(value: number, age: number | null, sex: NutritionSex | null): string {
  const band = publishedCardioBand(age, sex);
  const ages = age == null ? null : cardioAgeBand(age);
  if (!band || !ages || !sex) return `${figure(value)} ml/kg/min. ${VO2_SET_PROFILE_LINE}`;
  const label = value >= band.low ? 'Good' : value >= band.low * 0.85 ? 'Fair' : 'Poor';
  const place = value >= band.high
    ? 'in about the top quarter'
    : value >= band.low
      ? 'inside the middle half'
      : 'below the middle half';
  const group = `${sex === 'female' ? 'women' : 'men'} aged ${ages.min}–${ages.max}`;
  return `${figure(value)} is ${label} for ${group}, ${place}. The middle half for that group is ${figure(band.low)} to ${figure(band.high)} (Kaminsky and others, 2015).`;
}

function trendLine(chart: Vo2HealthChart): string | null {
  const readings = chart.points.filter((point) => point.source != null && point.empty !== true);
  if (readings.length === 0) return null;
  if (readings.length === 1) return `Only one reading in the last ${chart.days} days, so there is no trend yet.`;
  const first = readings[0]!;
  const last = readings[readings.length - 1]!;
  let low = first;
  let high = first;
  for (const point of readings) {
    if (point.value < low.value) low = point;
    if (point.value > high.value) high = point;
  }
  const span = `Over the last ${chart.days} days`;
  if (low.day < last.day && last.value > low.value) {
    const up = `up ${figure(last.value - low.value)} since the low`;
    if (first.day === low.day) {
      return `${span} it rose from ${figure(low.value)} on ${shortDay(low.day)} to ${figure(last.value)} on ${shortDay(last.day)}, ${up}.`;
    }
    return `${span} it went from ${figure(first.value)} on ${shortDay(first.day)} down to a low of ${figure(low.value)} on ${shortDay(low.day)}, and is now ${figure(last.value)} (${shortDay(last.day)}), ${up}.`;
  }
  if (last.value < high.value) {
    return `${span} it is down from a high of ${figure(high.value)} on ${shortDay(high.day)} to ${figure(last.value)} on ${shortDay(last.day)}, down ${figure(high.value - last.value)}.`;
  }
  return `${span} it has stayed at about ${figure(last.value)}.`;
}

function sourceLine(chart: Vo2HealthChart): string {
  const sources = new Set(chart.points.filter((point) => point.source != null && point.empty !== true).map((point) => point.source));
  if (sources.has('garmin') && sources.has('apple')) return 'Source: Garmin running VO2 max, with Apple Health on days Garmin has none.';
  if (sources.has('apple') || chart.latest?.source === 'apple') return 'Source: Apple Health VO2 max.';
  return 'Source: Garmin running VO2 max.';
}
