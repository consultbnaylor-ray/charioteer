/**
 * Range bars on the Health Stats chart cards.
 *
 * Green is the published range the chart already shades (lime band). Blue is the
 * person's own target from the same goal logic Thumos stats analysis uses
 * (statsAnalysis goalMark), so a target reads the same number everywhere.
 * A metric with no target in that logic shows green only. Nothing is invented.
 */
import { FITNESS_GOAL_LABEL, type FitnessGoal } from '@/domain/fitnessGoal';
import { athleticVo2Target, publishedCardioBand, vo2ForFitnessGoal } from '@/domain/fitnessSnapshot';
import { GOAL_LABEL, isAnyBoxer, type NutritionGoal, type NutritionSex } from '@/domain/nutrition';

export type TargetBand = {
  low: number;
  /** Null when the target has no upper limit, such as "at or above". */
  high: number | null;
  /** Which way is better when the reading is outside the band. */
  better: 'higher' | 'lower' | 'inside';
};

export type TargetContext = {
  age: number | null;
  sex: NutritionSex | null;
  goal: NutritionGoal | null;
  fitnessGoal?: FitnessGoal | null;
};

export type TargetMetric = 'vo2' | 'resting_heart_rate' | 'body_fat';

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function sportGoal(goal: NutritionGoal | null): boolean {
  return goal != null && (isAnyBoxer(goal) || goal === 'elite_runner' || goal === 'body_builder');
}

/** The target band behind goalMark. Null when the app has no target for this metric and goal. */
export function targetBandFor(id: TargetMetric, ctx: TargetContext): TargetBand | null {
  if (id === 'vo2' && ctx.fitnessGoal) {
    const aim = vo2ForFitnessGoal(ctx.age, ctx.sex, ctx.fitnessGoal);
    if (aim) return { low: aim.target, high: null, better: 'higher' };
  }
  if (!sportGoal(ctx.goal)) return null;
  if (id === 'vo2') {
    const boxing = athleticVo2Target(ctx.goal, ctx.sex);
    if (boxing) return { low: boxing.low, high: boxing.high, better: 'higher' };
    const ageBand = publishedCardioBand(ctx.age, ctx.sex);
    if (ageBand) return { low: ageBand.high, high: null, better: 'higher' };
    return null;
  }
  if (id === 'resting_heart_rate') return { low: 40, high: 60, better: 'lower' };
  if (id === 'body_fat' && ctx.sex) {
    return ctx.sex === 'female'
      ? { low: 14, high: 20, better: 'lower' }
      : { low: 6, high: 13, better: 'lower' };
  }
  return null;
}

/** Whose target it is, for the legend. */
export function targetOwner(id: TargetMetric, ctx: TargetContext): string | null {
  if (id === 'vo2' && ctx.fitnessGoal && vo2ForFitnessGoal(ctx.age, ctx.sex, ctx.fitnessGoal)) {
    return FITNESS_GOAL_LABEL[ctx.fitnessGoal];
  }
  return ctx.goal ? GOAL_LABEL[ctx.goal] : null;
}

export type HealthRangeBar = {
  value: number;
  scaleMin: number;
  scaleMax: number;
  healthy: { low: number; high: number };
  target: { low: number; high: number | null } | null;
  /** Legend lines. Each names its colour in words as well. */
  youLine: string;
  healthyLine: string;
  targetLine: string | null;
  /** "X to go to your target", or where the reading sits. Null with no target. */
  toGoLine: string | null;
  spoken: string;
};

function scaleFor(points: readonly (number | null)[]): { scaleMin: number; scaleMax: number } {
  const marks = points.filter((point): point is number => point != null && Number.isFinite(point));
  const low = Math.min(...marks);
  const high = Math.max(...marks);
  const pad = Math.max((high - low) * 0.15, Math.abs(high) * 0.04, 1);
  return { scaleMin: Math.max(0, low - pad), scaleMax: high + pad };
}

function span(low: number, high: number | null, text: (value: number) => string): string {
  return high == null ? `${text(low)}+` : `${text(low)}–${text(high)}`;
}

export function toGoLine(
  value: number,
  target: TargetBand,
  unit: string,
  text: (value: number) => string,
  aim: 'target' | 'goal' = 'target',
): string {
  const above = target.high != null && value > target.high;
  const below = value < target.low;
  if (!above && !below) return `You're in your ${aim} range.`;
  if (target.better === 'lower' && above && target.high != null) {
    return `${text(value - target.high)} ${unit} to come down to your ${aim}.`.replace(/\s+/g, ' ');
  }
  if (target.better === 'higher' && below) {
    return `${text(target.low - value)} ${unit} to go to your ${aim}.`.replace(/\s+/g, ' ');
  }
  return above ? `You're above your ${aim} range.` : `You're below your ${aim} range.`;
}

function build(input: {
  value: number;
  valueText: string;
  basis: string;
  healthy: { low: number; high: number };
  healthyLine: string;
  target: TargetBand | null;
  targetLine: string | null;
  toGo: string | null;
}): HealthRangeBar {
  const target = input.target ? { low: input.target.low, high: input.target.high } : null;
  // An open-ended target ("52+") gets room past its start so the blue reads as a band, not a sliver.
  const openEnd = target && target.high == null
    ? target.low + Math.max((input.healthy.high - input.healthy.low) * 0.5, target.low * 0.08)
    : null;
  const { scaleMin, scaleMax } = scaleFor([input.value, input.healthy.low, input.healthy.high, target?.low ?? null, target?.high ?? null, openEnd]);
  const youLine = `You, ${input.valueText} (${input.basis})`;
  const healthyLine = input.healthyLine;
  const targetLine = input.target ? input.targetLine : null;
  const toGoLine = input.target ? input.toGo : null;
  return {
    value: input.value,
    scaleMin,
    scaleMax,
    healthy: input.healthy,
    target,
    youLine,
    healthyLine,
    targetLine,
    toGoLine,
    spoken: [youLine, `Green, ${healthyLine}`, targetLine ? `Blue, ${targetLine}` : null, toGoLine].filter(Boolean).join('. '),
  };
}

function figure(value: number): string {
  return String(round1(value));
}

function whole(value: number): string {
  return Math.round(value).toLocaleString('en-GB');
}

/** VO2 max: green is the 25th to 75th percentile for age and sex (Kaminsky, Arena, and Myers, 2015). */
export function vo2RangeBar(value: number | null, ctx: TargetContext): HealthRangeBar | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  const healthy = publishedCardioBand(ctx.age, ctx.sex);
  if (!healthy) return null;
  const target = targetBandFor('vo2', ctx);
  const owner = targetOwner('vo2', ctx);
  return build({
    value,
    valueText: `${figure(value)} ml/kg/min`,
    basis: 'latest',
    healthy: { low: round1(healthy.low), high: round1(healthy.high) },
    healthyLine: `Typical for your age and sex, ${figure(healthy.low)}–${figure(healthy.high)} ml/kg/min`,
    target,
    targetLine: target
      ? `${owner ? `${owner} target` : 'Your target'}, ${span(target.low, target.high, figure)} ml/kg/min`
      : null,
    toGo: target ? toGoLine(value, target, 'ml/kg/min', figure) : null,
  });
}

/** Resting heart rate: green is the NHS usual adult range, 60 to 100 bpm. Not adjusted for age. */
export function restingRangeBar(
  value: number | null,
  ctx: TargetContext,
  usual: { low: number; high: number },
): HealthRangeBar | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  const target = targetBandFor('resting_heart_rate', ctx);
  const owner = targetOwner('resting_heart_rate', ctx);
  return build({
    value,
    valueText: `${whole(value)} bpm`,
    basis: 'average',
    healthy: usual,
    healthyLine: `NHS usual adult range, ${usual.low}–${usual.high} bpm`,
    target,
    targetLine: target ? `${owner ? `${owner} target` : 'Your target'}, ${span(target.low, target.high, whole)} bpm` : null,
    toGo: target ? toGoLine(Math.round(value), target, 'bpm', whole) : null,
  });
}

/** Steps: green is the research range the chart shades. Blue is the Garmin step goal, when one is set. */
export function stepsRangeBar(
  dailyAverage: number | null,
  research: { low: number; high: number },
  garminGoal: number | null,
): HealthRangeBar | null {
  if (dailyAverage == null || !Number.isFinite(dailyAverage) || dailyAverage <= 0) return null;
  const target: TargetBand | null = garminGoal != null && garminGoal > 0
    ? { low: Math.round(garminGoal), high: null, better: 'higher' }
    : null;
  return build({
    value: dailyAverage,
    valueText: `${whole(dailyAverage)} steps a day`,
    basis: 'average',
    healthy: research,
    healthyLine: `Research range, ${whole(research.low)}–${whole(research.high)} steps a day`,
    target,
    targetLine: target ? `Your Garmin step goal, ${whole(target.low)}+ steps a day` : null,
    toGo: target ? toGoLine(dailyAverage, target, 'steps a day', whole, 'goal') : null,
  });
}

/** Exercise minutes: green is the WHO 150 to 300 minutes a week, shown as a daily share. No personal target. */
export function exerciseRangeBar(
  dailyAverage: number | null,
  weekly: { low: number; high: number },
): HealthRangeBar | null {
  if (dailyAverage == null || !Number.isFinite(dailyAverage) || dailyAverage <= 0) return null;
  return build({
    value: dailyAverage,
    valueText: `${whole(dailyAverage)} min a day`,
    basis: 'average',
    healthy: { low: weekly.low / 7, high: weekly.high / 7 },
    healthyLine: `WHO range, ${weekly.low}–${weekly.high} min a week (about ${whole(weekly.low / 7)}–${whole(weekly.high / 7)} a day)`,
    target: null,
    targetLine: null,
    toGo: null,
  });
}
