import {
  EXERCISE_APPLE_CAPTION,
  EXERCISE_BOTH_CAPTION,
  EXERCISE_GARMIN_CAPTION,
  MODERATE_EMPTY,
  VIGOROUS_EMPTY,
} from '@/domain/activityMinutes';
import { GARMIN_CHART_SENTENCE, GARMIN_MIXED_CHART_SENTENCE, garminAttributionLabel } from '@/domain/garminBrand';
import type { GarminDaily } from '@/domain/garminConnect';
import { weekdayShort } from '@/domain/healthInsights';
import { EARLY_DAY_HOUR, londonHour } from '@/domain/statWindow';
import { chartDayLabel, chartDays } from '@/domain/workoutDay';

/** Garmin intensity minutes: one vigorous minute counts as two. Moderate stays one for one. */
export const GARMIN_VIGOROUS_MINUTE_WEIGHT = 2;

export const DAILY_ACTIVITY_TITLE = 'Daily activity';

export const DAILY_ACTIVITY_RINGS_HINT =
  'Rings and exercise minutes include all your movement, not just recorded workouts.';

export const DAILY_ACTIVITY_TAP_HINT = "Tap a bar to see that day's activity.";

export const DAILY_ACTIVITY_CONSENT =
  'Health data is off. Turn it on in Privacy & consent to see this.';

/** Text attribution on a single Garmin day. The tag is the visible credit. */
export const GARMIN_EXERCISE_SOURCE = 'Garmin';

/** Text attribution on a single Garmin day. The tag is the visible credit. */
export const GARMIN_CALORIE_SOURCE = 'Garmin';

export const APPLE_SOURCE = '(Apple Health)';

export const GARMIN_SOURCE = 'Garmin';

/** Whole-chart sentence when the days on screen use both sources. PENDING BEN APPROVAL. */
export const APPLE_AND_GARMIN_SOURCE = GARMIN_MIXED_CHART_SENTENCE;

export const EXERCISE_PERMISSION_HINT = 'Exercise minutes need permission in Apple Health.';

export const EXERCISE_PERMISSION_BUTTON = 'Open Health permissions';

/** Shown for the chart's last day when neither Apple Health nor Garmin has steps. */
export const NO_STEPS_YET_TODAY = 'No steps yet today';

export type ActivitySource = 'apple' | 'garmin';

export type DailyActivityPoint = {
  day: string;
  value: number;
  source: ActivitySource | null;
  label: string;
  /** A day with no reading. Zero with this unset is still drawn as an empty slot by older charts. */
  empty?: boolean;
};

export type AppleDayValue = { day: string; value: number };

export type AppleDailyActivity = {
  exerciseMinutes: AppleDayValue[];
  activeKcal: AppleDayValue[];
};

export function emptyAppleDailyActivity(): AppleDailyActivity {
  return { exerciseMinutes: [], activeKcal: [] };
}

/** `Thu 22 Oct`. */
export function activityDayName(day: string): string {
  return `${weekdayShort(day)} ${chartDayLabel(day)}`;
}

/**
 * Garmin's own intensity-minute rule. A day with neither duration is not a reading.
 * Stored minutes stay as Garmin sent them. The double count happens only here.
 */
export function garminExerciseMinutes(
  moderate: number | null | undefined,
  vigorous: number | null | undefined,
): number | null {
  if (moderate == null && vigorous == null) return null;
  const minutes = (moderate ?? 0) + GARMIN_VIGOROUS_MINUTE_WEIGHT * (vigorous ?? 0);
  if (!Number.isFinite(minutes) || minutes < 0) return null;
  return Math.round(minutes);
}

export function garminActiveKcal(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value < 0) return null;
  return Math.round(value);
}

/**
 * One value per day, oldest first.
 * `apple` uses Apple Health when that day is above zero, and Garmin only when Apple is missing.
 * `garmin` uses Garmin when that day has a reading, and Apple Health only when Garmin is missing.
 * `higher` uses the larger daily total. The two sources are never added.
 */
export function dailyActivitySeries(
  endDay: string,
  span: number,
  apple: readonly AppleDayValue[],
  garmin: ReadonlyMap<string, number>,
  labelFor: (day: string, value: number, source: ActivitySource | null) => string,
  pick: 'apple' | 'higher' | 'garmin' = 'apple',
): DailyActivityPoint[] {
  const appleByDay = new Map<string, number>();
  for (const row of apple) {
    if (!(row.value > 0)) continue;
    appleByDay.set(row.day, (appleByDay.get(row.day) ?? 0) + row.value);
  }
  return chartDays(endDay, span).map((day) => {
    const appleRaw = appleByDay.get(day);
    const garminRaw = garmin.get(day);
    const appleValue = appleRaw != null && appleRaw > 0 ? Math.round(appleRaw) : null;
    const garminValue = garminRaw != null && garminRaw > 0 ? Math.round(garminRaw) : null;
    const useGarmin = garminValue != null && (appleValue == null || pick === 'garmin' || (pick === 'higher' && garminValue > appleValue));
    if (useGarmin && garminValue != null) {
      return { day, value: garminValue, source: 'garmin' as const, label: labelFor(day, garminValue, 'garmin') };
    }
    if (appleValue != null) {
      return { day, value: appleValue, source: 'apple' as const, label: labelFor(day, appleValue, 'apple') };
    }
    return { day, value: 0, source: null, label: labelFor(day, 0, null) };
  });
}

export function exerciseMinutesLabel(
  day: string,
  minutes: number,
  source: ActivitySource | null,
  parts?: { moderate: number; vigorous: number },
): string {
  const name = activityDayName(day);
  if (source == null) return `No exercise minutes for ${name}.`;
  if (source === 'apple') return `Exercise minutes, ${name}: ${minutes} min. Apple Health. Not doubled.`;
  const moderate = parts?.moderate ?? 0;
  const vigorous = parts?.vigorous ?? 0;
  return `Exercise minutes, ${name}: ${minutes} min. ${moderate} moderate and ${vigorous} vigorous, vigorous counted twice. ${garminAttributionLabel(null)}.`;
}

/** The line under Exercise minutes. It names only the sources that have a bar. */
export function exerciseChartCaption(
  points: readonly { value: number; source: ActivitySource | null }[],
): string | null {
  let apple = false;
  let garmin = false;
  for (const point of points) {
    if (point.source == null || !(point.value > 0)) continue;
    if (point.source === 'apple') apple = true;
    if (point.source === 'garmin') garmin = true;
  }
  if (apple && garmin) return EXERCISE_BOTH_CAPTION;
  if (garmin) return EXERCISE_GARMIN_CAPTION;
  if (apple) return EXERCISE_APPLE_CAPTION;
  return null;
}

export function activeCaloriesLabel(day: string, kcal: number, source: ActivitySource | null): string {
  const line = `Active calories, ${activityDayName(day)}: ${kcal} kcal`;
  if (source === 'garmin') return `${line}. ${garminAttributionLabel(null)}`;
  if (source === 'apple') return `${line} ${APPLE_SOURCE}`;
  return line;
}

const ATTRIBUTION_NOTES = new Set<string>([
  GARMIN_CHART_SENTENCE,
  GARMIN_MIXED_CHART_SENTENCE,
  GARMIN_SOURCE,
  GARMIN_CALORIE_SOURCE,
  GARMIN_EXERCISE_SOURCE,
  '(Garmin)',
  '(Garmin, vigorous counted twice)',
  '(Apple Health and Garmin)',
  '(Apple Health and Garmin, vigorous counted twice)',
  'Garmin overnight HRV',
  'Overnight HRV',
]);

/** Drops a source caption so it is not repeated in a collapsed footnote. */
export function footnoteWithoutAttribution(note: string | null): string | null {
  if (!note) return null;
  const lines = note.split('\n').map((line) => line.trim()).filter((line) => line.length > 0 && !ATTRIBUTION_NOTES.has(line));
  return lines.length ? lines.join('\n') : null;
}

/**
 * Caption for the days that actually have a number.
 * A zero or a Garmin row that was not used does not count.
 */
export function chartSourceCaption(
  points: readonly { value: number; source: ActivitySource | null }[],
  options?: { vigorous?: boolean; includeZero?: boolean },
): string | null {
  let apple = false;
  let garmin = false;
  for (const point of points) {
    if (point.source == null || !Number.isFinite(point.value)) continue;
    if (!options?.includeZero && !(point.value > 0)) continue;
    if (point.source === 'apple') apple = true;
    if (point.source === 'garmin') garmin = true;
  }
  if (apple && garmin) return GARMIN_MIXED_CHART_SENTENCE;
  if (garmin) return GARMIN_CHART_SENTENCE;
  if (apple) return APPLE_SOURCE;
  return null;
}

export function exerciseSeries(
  endDay: string,
  span: number,
  apple: readonly AppleDayValue[],
  dailies: readonly GarminDaily[],
): DailyActivityPoint[] {
  const garmin = new Map<string, number>();
  const parts = new Map<string, { moderate: number; vigorous: number }>();
  for (const daily of dailies) {
    const minutes = garminExerciseMinutes(daily.moderateMinutes, daily.vigorousMinutes);
    if (minutes == null || minutes <= 0) continue;
    garmin.set(daily.calendarDate, minutes);
    parts.set(daily.calendarDate, {
      moderate: Math.round(daily.moderateMinutes ?? 0),
      vigorous: Math.round(daily.vigorousMinutes ?? 0),
    });
  }
  return dailyActivitySeries(endDay, span, apple, garmin, (day, value, source) => (
    exerciseMinutesLabel(day, value, source, source === 'garmin' ? parts.get(day) : undefined)
  ));
}

/** Garmin moderate or vigorous minutes, one for one. A missing number is an empty slot. A stored 0 is a zero bar. */
export function garminMinuteSeries(
  endDay: string,
  span: number,
  dailies: readonly GarminDaily[],
  kind: 'moderate' | 'vigorous',
): DailyActivityPoint[] {
  const stored = new Map<string, number>();
  for (const daily of dailies) {
    const raw = kind === 'moderate' ? daily.moderateMinutes : daily.vigorousMinutes;
    if (raw == null || !Number.isFinite(raw) || raw < 0) continue;
    stored.set(daily.calendarDate, Math.round(raw));
  }
  const title = kind === 'moderate' ? 'Moderate minutes' : 'Vigorous minutes';
  return chartDays(endDay, span).map((day) => {
    const value = stored.get(day);
    if (value == null) {
      const missing = kind === 'moderate'
        ? `No Garmin moderate minutes for ${activityDayName(day)}. Apple exercise time is on Exercise minutes.`
        : `No Garmin vigorous minutes for ${activityDayName(day)}. Apple exercise time is on Exercise minutes.`;
      return { day, value: 0, source: null, empty: true, label: missing };
    }
    return {
      day,
      value,
      source: 'garmin' as const,
      empty: false,
      label: `${title}, ${activityDayName(day)}: ${value} min. Garmin.`,
    };
  });
}

export function minuteTypeEmpty(kind: 'moderate' | 'vigorous'): string {
  return kind === 'moderate' ? MODERATE_EMPTY : VIGOROUS_EMPTY;
}

export function calorieSeries(
  endDay: string,
  span: number,
  apple: readonly AppleDayValue[],
  dailies: readonly GarminDaily[],
): DailyActivityPoint[] {
  const garmin = new Map<string, number>();
  for (const daily of dailies) {
    const kcal = garminActiveKcal(daily.activeKilocalories);
    if (kcal == null || kcal <= 0) continue;
    garmin.set(daily.calendarDate, kcal);
  }
  return dailyActivitySeries(endDay, span, apple, garmin, activeCaloriesLabel);
}

function groupedCount(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  if (Number.isInteger(rounded)) return Math.round(rounded).toLocaleString('en-GB');
  return rounded.toLocaleString('en-GB', { maximumFractionDigits: 1 });
}

function previousIsoDay(day: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/** Today, yesterday, or a UK weekday date such as "On Tue 3 Nov". */
export function viewedDayHeading(day: string, today: string, now?: Date): string {
  if (day === today) {
    const open = londonHour(now ?? new Date()) < EARLY_DAY_HOUR;
    return open ? 'Today so far' : 'Today';
  }
  if (day === previousIsoDay(today)) return 'Yesterday';
  return `On ${activityDayName(day)}`;
}

/**
 * Day range names the chosen day. Today before 5pm London is "Today so far".
 * Longer ranges keep the highest day.
 */
export function rangeScaleLine(input: {
  points: readonly { day?: string; value: number; source?: ActivitySource | null }[];
  unit: string;
  days: number;
  cumulative?: boolean;
  now?: Date;
  today?: string;
  textFor?: (value: number) => string;
}): string | null {
  if (input.days !== 1) return mostInOneDay(input.points, input.unit);
  let latest: { day: string; value: number; source: ActivitySource | null } | null = null;
  for (const point of input.points) {
    if (!(point.value > 0)) continue;
    latest = { day: point.day ?? '', value: point.value, source: point.source ?? null };
  }
  if (!latest) return null;
  const today = input.today ?? latest.day;
  const heading = latest.day ? viewedDayHeading(latest.day, today, input.now) : null;
  const early = londonHour(input.now ?? new Date()) < EARLY_DAY_HOUR;
  const head = heading == null
    ? (input.cumulative && early ? 'Today so far' : 'Today')
    : (!input.cumulative && heading === 'Today so far' ? 'Today' : heading);
  const amount = input.textFor ? input.textFor(latest.value) : `${groupedCount(latest.value)} ${input.unit}`.trim();
  const named = latest.source === 'garmin' ? ` ${GARMIN_SOURCE}` : latest.source === 'apple' ? ` ${APPLE_SOURCE}` : '';
  return `${head}: ${amount}${named}`;
}

export function mostInOneDay(points: readonly { value: number; source?: ActivitySource | null }[], unit: string): string | null {
  let best: { value: number; source: ActivitySource | null } | null = null;
  let mixed = false;
  for (const point of points) {
    if (!(point.value > 0)) continue;
    const source = point.source ?? null;
    if (!best || point.value > best.value) {
      best = { value: point.value, source };
      mixed = false;
    } else if (point.value === best.value && source !== best.source) mixed = true;
  }
  if (!best) return null;
  const named = !mixed && best.source === 'garmin' ? ` ${GARMIN_SOURCE}` : !mixed && best.source === 'apple' ? ` ${APPLE_SOURCE}` : '';
  return `Most in one day ${best.value} ${unit}${named}`;
}

export function appleDayValues(
  samples: readonly { kind: string; value: number; recordedOn: string }[],
  kind: string,
): AppleDayValue[] {
  return samples.flatMap((sample) => {
    if (sample.kind !== kind || !(sample.value > 0)) return [];
    const day = sample.recordedOn.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return [];
    return [{ day, value: sample.value }];
  });
}

/** Walking plus running, and cycling, in metres. The distance chart adds them per day. */
export function appleDistanceDays(
  samples: readonly { kind: string; value: number; recordedOn: string }[],
): AppleDayValue[] {
  return [
    ...appleDayValues(samples, 'distance_walk_run_m'),
    ...appleDayValues(samples, 'distance_cycle_m'),
  ];
}

function sourced(name: string, day: string, value: string, unit: string, source: ActivitySource | null): string {
  return withSource(`${name}, ${activityDayName(day)}: ${value} ${unit}`, source);
}

function withSource(line: string, source: ActivitySource | null): string {
  if (source === 'apple') return `${line} ${APPLE_SOURCE}`;
  if (source === 'garmin') return `${line} ${GARMIN_SOURCE}`;
  return line;
}

function garminNumber(dailies: readonly GarminDaily[], pick: (daily: GarminDaily) => number | null | undefined): Map<string, number> {
  const garmin = new Map<string, number>();
  for (const daily of dailies) {
    const value = pick(daily);
    if (value == null || !Number.isFinite(value) || value <= 0) continue;
    garmin.set(daily.calendarDate, Math.round(value));
  }
  return garmin;
}

export function hrvSdnnSeries(
  endDay: string,
  span: number,
  apple: readonly AppleDayValue[],
): DailyActivityPoint[] {
  return dailyActivitySeries(endDay, span, apple, new Map(), (day, value, source) => (
    sourced('Heart rate variability SDNN', day, String(Math.round(value)), 'ms', source)
  ));
}

export function stepsSeries(
  endDay: string,
  span: number,
  apple: readonly AppleDayValue[],
  dailies: readonly GarminDaily[],
): DailyActivityPoint[] {
  return dailyActivitySeries(endDay, span, apple, garminNumber(dailies, (daily) => daily.steps), (day, value, source) => {
    if (day === endDay && !(value > 0)) return NO_STEPS_YET_TODAY;
    return sourced('Steps', day, value.toLocaleString('en-GB'), 'steps', source);
  }, 'higher');
}

export function distanceText(metres: number): string {
  if (metres >= 1000) {
    const km = Math.round(metres / 100) / 10;
    return `${Number.isInteger(km) ? String(km) : km.toFixed(1)} km`;
  }
  return `${Math.round(metres)} m`;
}

export type WeekDistanceSummary = {
  totalMetres: number;
  total: string;
  /** Null when every day in view is still an open part-day. */
  average: string | null;
  /** One line. "Today so far" appears only for an open today, never for a past day. */
  line: string;
};

/**
 * Week total uses every day that has a distance.
 * The daily average uses full days only: a today that is still before 5pm London stays out.
 */
export function weekDistanceSummary(
  points: readonly { day: string; value: number; empty?: boolean }[],
  today: string,
  now: Date = new Date(),
): WeekDistanceSummary | null {
  const valued = points.filter((point) => point.value > 0 && point.empty !== true);
  if (!valued.length) return null;
  const totalMetres = valued.reduce((sum, point) => sum + point.value, 0);
  const full = valued.filter((point) => viewedDayHeading(point.day, today, now) !== 'Today so far');
  const average = full.length
    ? distanceText(full.reduce((sum, point) => sum + point.value, 0) / full.length)
    : null;
  const best = valued.reduce((top, point) => (point.value > top.value ? point : top));
  const todayPoint = valued.find((point) => point.day === today) ?? null;
  let line = `Best day ${distanceText(best.value)} on ${activityDayName(best.day)}.`;
  if (todayPoint && todayPoint.day !== best.day) {
    const heading = viewedDayHeading(todayPoint.day, today, now);
    if (heading === 'Today so far') line += ` Today ${distanceText(todayPoint.value)} so far.`;
    else if (heading === 'Today') line += ` Today ${distanceText(todayPoint.value)}.`;
  }
  return {
    totalMetres,
    total: distanceText(totalMetres),
    average: average ? `${average}/day avg` : null,
    line,
  };
}

export function distanceSeries(
  endDay: string,
  span: number,
  dailies: readonly GarminDaily[],
  apple: readonly AppleDayValue[] = [],
): DailyActivityPoint[] {
  return dailyActivitySeries(endDay, span, apple, garminNumber(dailies, (daily) => daily.distanceMetres), (day, value, source) => (
    withSource(`Distance, ${activityDayName(day)}: ${distanceText(value)}`, source)
  ));
}

export function floorsSeries(
  endDay: string,
  span: number,
  dailies: readonly GarminDaily[],
  apple: readonly AppleDayValue[] = [],
): DailyActivityPoint[] {
  return dailyActivitySeries(endDay, span, apple, garminNumber(dailies, (daily) => daily.floorsClimbed), (day, value, source) => (
    sourced('Floors', day, String(value), 'floors', source)
  ));
}

export function restingSeries(
  endDay: string,
  span: number,
  apple: readonly AppleDayValue[],
  dailies: readonly GarminDaily[],
): DailyActivityPoint[] {
  return dailyActivitySeries(endDay, span, apple, garminNumber(dailies, (daily) => daily.restingHeartRateBpm), (day, value, source) => (
    sourced('Resting heart rate', day, String(value), 'bpm', source)
  ), 'garmin');
}

export function seriesHasValue(points: readonly { value: number }[]): boolean {
  return points.some((point) => point.value > 0);
}

export function garminLatestLines(input: {
  dailies: readonly GarminDaily[];
  sleep: readonly { calendarDate: string; sleepScore: number | null }[];
  respiration: readonly { calendarDate: string; averageBreathsPerMinute: number | null }[];
  pulseOx: readonly { calendarDate: string; averageSpo2: number | null }[];
  hrv: readonly { calendarDate: string; lastNightAvgMs: number | null }[];
}): string[] {
  const daily = [...input.dailies].sort((left, right) => left.calendarDate.localeCompare(right.calendarDate)).at(-1) ?? null;
  const lines: string[] = [];
  const push = (name: string, day: string, value: string, unit: string) => {
    lines.push(`${name}, ${activityDayName(day)}: ${value} ${unit} ${GARMIN_SOURCE}`);
  };
  if (daily?.stepGoal != null) push('Step goal', daily.calendarDate, daily.stepGoal.toLocaleString('en-GB'), 'steps');
  if (daily?.averageStressLevel != null) push('Average stress', daily.calendarDate, String(daily.averageStressLevel), 'score');
  if (daily?.bodyBatteryCharged != null) push('Body battery charged', daily.calendarDate, String(daily.bodyBatteryCharged), 'score');
  if (daily?.bodyBatteryDrained != null) push('Body battery drained', daily.calendarDate, String(daily.bodyBatteryDrained), 'score');
  if (daily?.bodyBatteryHighest != null) push('Body battery highest', daily.calendarDate, String(daily.bodyBatteryHighest), 'score');
  if (daily?.bodyBatteryLowest != null) push('Body battery lowest', daily.calendarDate, String(daily.bodyBatteryLowest), 'score');
  const night = [...input.sleep].filter((row) => row.sleepScore != null).sort((left, right) => left.calendarDate.localeCompare(right.calendarDate)).at(-1);
  if (night?.sleepScore != null) push('Sleep score', night.calendarDate, String(night.sleepScore), 'score');
  const breath = [...input.respiration].filter((row) => row.averageBreathsPerMinute != null).sort((left, right) => left.calendarDate.localeCompare(right.calendarDate)).at(-1);
  if (breath?.averageBreathsPerMinute != null) push('Respiration', breath.calendarDate, String(breath.averageBreathsPerMinute), 'breaths/min');
  const oxygen = [...input.pulseOx].filter((row) => row.averageSpo2 != null).sort((left, right) => left.calendarDate.localeCompare(right.calendarDate)).at(-1);
  if (oxygen?.averageSpo2 != null) push('Pulse ox', oxygen.calendarDate, String(oxygen.averageSpo2), '%');
  const hrv = [...input.hrv].filter((row) => row.lastNightAvgMs != null).sort((left, right) => left.calendarDate.localeCompare(right.calendarDate)).at(-1);
  if (hrv?.lastNightAvgMs != null) push('Overnight HRV', hrv.calendarDate, String(hrv.lastNightAvgMs), 'ms');
  return lines;
}

const AXIS_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** A phone-width chart, used only to keep neighbouring labels from sitting on each other. */
const AXIS_CHART_PX = 340;
const AXIS_CHAR_PX = 5.6;

export type ActivityAxisMark = {
  index: number;
  /** Empty when the date is marked with a line but the words would overlap. */
  label: string;
  /** Monday on a month chart, or the 1st on a longer chart. */
  divider: boolean;
};

/**
 * Dates under the bars. A week is left to the weekday letters.
 * Thirty days marks each Monday as `3 Nov`. Longer charts mark the 1st as `Nov`.
 * The last day is always labelled. A label that would overlap the next one is dropped.
 */
export function activityAxisPlan(days: readonly string[]): ActivityAxisMark[] {
  const count = days.length;
  if (count <= 7) return [];
  const byMonth = count > 31;
  const marks: ActivityAxisMark[] = [];
  days.forEach((day, index) => {
    const parts = axisDayParts(day);
    if (!parts) return;
    const last = index === count - 1;
    const start = byMonth ? parts.date === 1 : parts.weekday === 1;
    if (!start && !last) return;
    const label = byMonth && parts.date === 1
      ? AXIS_MONTHS[parts.month - 1]
      : `${parts.date} ${AXIS_MONTHS[parts.month - 1]}`;
    marks.push({ index, label, divider: start });
  });
  const visible = new Set(dropOverlappingAxisMarks(marks, count).map((mark) => mark.index));
  return marks.map((mark) => (visible.has(mark.index) ? mark : { ...mark, label: '' }));
}

export type ActivityBarAxis = {
  /** One slot per day. Blank when that day is thinned off a long axis. */
  labels: string[];
  /** Monday on a month chart, or the 1st on a longer chart. */
  dividers: number[];
};

/**
 * Labels under one bar per day.
 * A week uses weekday initials. Longer ranges use the thinned dates from `activityAxisPlan`.
 */
export function activityBarAxis(days: readonly string[]): ActivityBarAxis {
  if (days.length <= 7) {
    return { labels: days.map((day) => weekdayShort(day).slice(0, 1)), dividers: [] };
  }
  const plan = activityAxisPlan(days);
  const labels = days.map(() => '');
  const dividers: number[] = [];
  for (const mark of plan) {
    if (mark.index < 0 || mark.index >= days.length) continue;
    if (mark.label) labels[mark.index] = mark.label;
    if (mark.divider) dividers.push(mark.index);
  }
  return { labels, dividers };
}

export type ActivityFullDayStats = {
  /** Total of the finished days that count. Null when none do. */
  sum: number | null;
  /** Mean of those days. A stored zero counts. Today does not. */
  average: number | null;
  days: number;
};

function activityReadingStarted(point: { value: number; empty?: boolean; source?: ActivitySource | null }): boolean {
  if (point.empty) return false;
  if (point.value > 0) return true;
  return point.source != null;
}

/**
 * Finished days for a range average.
 * Today is still open, so it stays out.
 * Days before the first stored reading stay out too: a 90-day chart must not treat
 * unloaded history as a run of zeros. After that first reading, a quiet day counts as zero
 * for a daily total (steps, minutes, distance). A rate such as resting heart rate skips
 * those quiet days: a missing bpm is not zero.
 */
export function activityFullDayStats(
  points: readonly { day: string; value: number; empty?: boolean; source?: ActivitySource | null }[],
  today: string,
  quietDays: 'zero' | 'skip' = 'zero',
): ActivityFullDayStats {
  let earliest = '';
  for (const point of points) {
    if (!activityReadingStarted(point)) continue;
    if (!earliest || point.day < earliest) earliest = point.day;
  }
  if (!earliest) return { sum: null, average: null, days: 0 };
  const finished = points.filter((point) => {
    if (!(point.day < today) || point.day < earliest || !Number.isFinite(point.value)) return false;
    if (quietDays === 'skip') return activityReadingStarted(point) && point.value > 0;
    return true;
  });
  if (finished.length === 0) return { sum: null, average: null, days: 0 };
  const sum = finished.reduce((total, point) => total + (point.empty || !(point.value > 0) ? 0 : point.value), 0);
  return { sum, average: sum / finished.length, days: finished.length };
}

/** "Average 8 min a day over 6 full days." Today is not named. */
export function activityAverageLine(average: number | null, days: number, amount: string): string {
  if (average == null || days <= 0) return 'Not enough finished days for an average yet.';
  const noun = days === 1 ? 'day' : 'days';
  return `Average ${amount} a day over ${days} full ${noun}.`;
}

function axisDayParts(day: string): { month: number; date: number; weekday: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  if (month < 1 || month > 12 || date < 1 || date > 31) return null;
  return { month, date, weekday: new Date(Date.UTC(year, month - 1, date)).getUTCDay() };
}

function dropOverlappingAxisMarks(marks: ActivityAxisMark[], count: number): ActivityAxisMark[] {
  const lastIndex = count - 1;
  const kept: ActivityAxisMark[] = [];
  for (const mark of marks) {
    if (mark.index === lastIndex) continue;
    const previous = kept[kept.length - 1];
    if (previous && axisMarksOverlap(previous, mark, count)) continue;
    kept.push(mark);
  }
  const last = marks.find((mark) => mark.index === lastIndex);
  if (!last) return kept;
  while (kept.length > 0 && axisMarksOverlap(kept[kept.length - 1], last, count)) kept.pop();
  return [...kept, last];
}

function axisMarksOverlap(left: ActivityAxisMark, right: ActivityAxisMark, count: number): boolean {
  const leftBox = axisLabelBox(left, count);
  const rightBox = axisLabelBox(right, count);
  return leftBox.right + 4 > rightBox.left;
}

function axisLabelBox(mark: ActivityAxisMark, count: number): { left: number; right: number } {
  const column = AXIS_CHART_PX / count;
  const width = mark.label.length * AXIS_CHAR_PX + 4;
  const start = mark.index * column;
  const end = start + column;
  if (mark.index <= 1) return { left: start, right: start + width };
  if (mark.index >= count - 2) return { left: end - width, right: end };
  const centre = start + column / 2;
  return { left: centre - width / 2, right: centre + width / 2 };
}

/** One source. The peak line's own "(Apple Health)" is dropped when the chart caption already names a source. */
/** Fewer readings than a third of the days, over more than two weeks, with the line chart drawn. */
export function sparseLineOnly(points: readonly DailyActivityPoint[], span: number, showLine: boolean): boolean {
  if (!showLine || span <= 14) return false;
  const filled = points.filter((point) => point.source != null && point.empty !== true).length;
  return filled * 3 < points.length;
}

export function activityScaleLine(scale: string | null, note: string | null): string | null {
  const left = scale?.trim() ?? '';
  const right = note?.trim() ?? '';
  if (!left) return right || null;
  if (!right) return left;
  const bare = left.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (right.startsWith('(')) return `${bare} ${right}`;
  const stem = bare.endsWith('.') ? bare : `${bare}.`;
  return `${stem} ${right}`;
}

/** Highest real reading. An empty day, or a missing day stored as zero, does not set the scale. */
export function chartScalePeak(
  points: readonly { value: number; empty?: boolean; source?: ActivitySource | null }[],
  marks: readonly number[] = [],
): number {
  const values = [1];
  for (const point of points) {
    if (point.empty || (point.source == null && !(point.value > 0))) continue;
    if (point.value > 0) values.push(point.value);
  }
  for (const mark of marks) {
    if (mark > 0) values.push(mark);
  }
  return Math.max(...values);
}

export function seriesUsesGarmin(points: readonly { source: ActivitySource | null }[]): boolean {
  return points.some((point) => point.source === 'garmin');
}
