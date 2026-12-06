import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { exerciseRangeBar, restingRangeBar, stepsRangeBar, targetBandFor, toGoLine, vo2RangeBar } from '@/domain/healthRangeBar';
import { vo2ForFitnessGoal } from '@/domain/fitnessSnapshot';

const ben = { age: 45, sex: 'male' as const, goal: 'elite_cruiser_boxer' as const, fitnessGoal: 'elite' as const };

describe('health range bars', () => {
  it('puts VO2 max on the age band with the Elite Athlete target from the fitness goal', () => {
    const bar = vo2RangeBar(45, ben)!;
    const aim = vo2ForFitnessGoal(45, 'male', 'elite')!;
    expect(bar.healthy.low).toBeLessThan(bar.healthy.high);
    expect(bar.target).toEqual({ low: aim.target, high: null });
    expect(bar.healthyLine).toMatch(/^Typical for your age and sex, /);
    expect(bar.targetLine).toBe(`Elite Athlete target, ${aim.target}+ ml/kg/min`);
    expect(bar.youLine).toBe('You, 45 ml/kg/min (latest)');
    expect(bar.toGoLine).toBe(`${Math.round((aim.target - 45) * 10) / 10} ml/kg/min to go to your target.`);
  });

  it('falls back to the boxing band when no fitness goal is given', () => {
    expect(vo2RangeBar(45, { ...ben, fitnessGoal: null })!.target).toEqual({ low: 56, high: 62 });
  });

  it('shows no VO2 bar without age and sex, and green only when there is no target', () => {
    expect(vo2RangeBar(45, { age: null, sex: null, goal: null })).toBeNull();
    const plain = vo2RangeBar(40, { age: 45, sex: 'female', goal: 'lose_weight', fitnessGoal: null })!;
    expect(plain.target).toBeNull();
    expect(plain.targetLine).toBeNull();
    expect(plain.toGoLine).toBeNull();
  });

  it('gives resting heart rate the NHS range and the sport target only for a sport goal', () => {
    const bar = restingRangeBar(66, ben, { low: 60, high: 100 })!;
    expect(bar.target).toEqual({ low: 40, high: 60 });
    expect(bar.toGoLine).toBe('6 bpm to come down to your target.');
    expect(restingRangeBar(66, { ...ben, goal: 'lose_weight' }, { low: 60, high: 100 })!.target).toBeNull();
  });

  it('uses the Garmin step goal as the steps target and nothing for exercise minutes', () => {
    expect(stepsRangeBar(7412, { low: 8000, high: 10000 }, 10000)!.toGoLine).toBe('2,588 steps a day to go to your goal.');
    expect(stepsRangeBar(7412, { low: 8000, high: 10000 }, null)!.target).toBeNull();
    expect(exerciseRangeBar(31, { low: 150, high: 300 })!.target).toBeNull();
  });

  it('says when the reading is inside the target', () => {
    expect(toGoLine(55, { low: 52, high: null, better: 'higher' }, 'ml/kg/min', String)).toBe("You're in your target range.");
  });

  it('keeps the body fat target the same as Thumos stats analysis', () => {
    expect(targetBandFor('body_fat', ben)).toEqual({ low: 6, high: 13, better: 'lower' });
    expect(targetBandFor('body_fat', { ...ben, goal: 'lose_weight' })).toBeNull();
  });

  it('draws the bar on the VO2 max, resting heart rate, steps, and exercise cards', () => {
    const source = readFileSync('src/ui/DailyActivity.tsx', 'utf8');
    expect(source).toContain('vo2RangeBar(');
    expect(source).toContain('restingRangeBar(');
    expect(source).toContain('stepsRangeBar(');
    expect(source).toContain('exerciseRangeBar(');
    expect(readFileSync('src/ui/HealthStatBoard.tsx', 'utf8')).toContain("legend={tile.visual.kind === 'zone'}");
  });
});
