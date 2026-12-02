import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { sparseLineOnly } from '@/domain/dailyActivity';
import { buildVo2HealthChart, vo2MeaningLines } from '@/domain/vo2HealthChart';

const endDay = '2026-11-29';

describe('Health Stats VO2 max chart', () => {
  it('looks back 90 days on a 30-day period and prefers a Garmin day over Apple Health', () => {
    const chart = buildVo2HealthChart({
      endDay,
      periodDays: 30,
      garmin: [{ calendarDate: '2026-11-20', vo2Max: 45 }, { calendarDate: '2026-09-15', vo2Max: 44 }],
      samples: [
        { kind: 'vo2_max', value: 41.2, recordedOn: '2026-11-20T08:00:00Z' },
        { kind: 'vo2_max', value: 42.5, recordedOn: '2026-10-10T08:00:00Z' },
        { kind: 'steps', value: 9000, recordedOn: '2026-11-20' },
      ],
    });
    expect(chart.days).toBe(90);
    expect(chart.points).toHaveLength(90);
    expect(chart.points.at(-1)?.day).toBe(endDay);
    expect(chart.readingCount).toBe(3);
    expect(chart.points.find((point) => point.day === '2026-11-20')).toMatchObject({ value: 45, source: 'garmin' });
    expect(chart.points.find((point) => point.day === '2026-10-10')).toMatchObject({ value: 42.5, source: 'apple' });
    expect(chart.latest).toEqual({ value: 45, day: '2026-11-20', source: 'garmin' });
    expect(chart.caption).toBe('Latest 45 ml/kg/min on 20 Nov (Garmin). Showing the last 90 days, not just the selected period, because VO2 max only updates after some workouts. 3 readings in that time.');
  });

  it('keeps a longer selected period', () => {
    const chart = buildVo2HealthChart({ endDay, periodDays: 180, garmin: [], samples: [{ kind: 'vo2_max', value: 40, recordedOn: '2026-07-01' }] });
    expect(chart.days).toBe(180);
    expect(chart.caption).toContain('Showing the last 180 days.');
    expect(chart.caption).toContain('(Apple Health)');
  });

  it('stretches back to an older latest reading, up to a year', () => {
    const chart = buildVo2HealthChart({ endDay, periodDays: 7, garmin: [], samples: [{ kind: 'vo2_max', value: 40, recordedOn: '2026-06-01' }] });
    expect(chart.days).toBe(182);
    expect(chart.readingCount).toBe(1);
  });

  it('has no caption when there is no VO2 max at all', () => {
    const chart = buildVo2HealthChart({ endDay, periodDays: 7, garmin: [{ calendarDate: '2026-11-20', vo2Max: null }], samples: [] });
    expect(chart.latest).toBeNull();
    expect(chart.caption).toBeNull();
    expect(chart.points.every((point) => point.empty)).toBe(true);
  });

  it('is drawn on Health Stats only when a VO2 reading exists', () => {
    const health = readFileSync('src/app/(main)/health.tsx', 'utf8');
    const charts = readFileSync('src/ui/DailyActivity.tsx', 'utf8');
    expect(health).toContain('healthVo2Samples={vo2Samples}');
    expect(charts).toContain('title="VO2 max"');
    expect(charts).toContain('vo2Health?.latest');
    expect(charts).toContain("garminGetReadingSteps('vo2'), VO2_APPLE_STEP");
    expect(charts).toContain('<ChartSectionHeading icon={icon} divider={divider} source={cardSource}>{title}</ChartSectionHeading>');
  });

  it("fills What this data means from Ben's readings", () => {
    const garmin = [
      ['2026-09-20', 46.9], ['2026-09-28', 46.1], ['2026-10-05', 44.8], ['2026-10-12', 43.0], ['2026-10-19', 42.2],
      ['2026-10-25', 41.4], ['2026-11-02', 42.0], ['2026-11-09', 43.1], ['2026-11-16', 44.0], ['2026-11-22', 44.6], ['2026-11-29', 45],
    ].map(([day, value]) => ({ calendarDate: day as string, vo2Max: value as number }));
    const chart = buildVo2HealthChart({ endDay, periodDays: 30, garmin, samples: [] });
    expect(chart.readingCount).toBe(11);
    expect(sparseLineOnly(chart.points, chart.days, true)).toBe(true);
    const lines = vo2MeaningLines({ chart, age: 45, sex: 'male' });
    expect(lines).toEqual([
      'VO2 max estimates how much oxygen your body can use at full effort, in ml/kg/min. Higher usually means fitter heart and lungs.',
      '45 is Good for men aged 40–49, in about the top quarter. The middle half for that group is 31.9 to 45 (Kaminsky and others, 2015).',
      'Over the last 90 days it went from 46.9 on 20 Sep down to a low of 41.4 on 25 Oct, and is now 45 (29 Nov), up 3.6 since the low.',
      'It tends to rise with regular easy zone 2 sessions plus some interval training. Garmin updates it after outdoor runs or walks with GPS and heart rate.',
      'Source: Garmin running VO2 max.',
      'Garmin and Apple Watch work it out differently, so their figures can differ by a few points.',
      'This is an approximation. Not medical advice.',
    ]);
    const noSex = vo2MeaningLines({ chart, age: 45, sex: null });
    expect(noSex[1]).toBe('45 ml/kg/min. Set your age and sex in your profile to see how this compares with people of your age and sex.');
    expect(noSex.at(-1)).toBe('This is an approximation. Not medical advice.');
  });

  it('keeps bars for dense or short charts and drops the hairline strip for sparse long ones', () => {
    const dense = Array.from({ length: 30 }, (_, index) => ({ day: `d${index}`, value: 5, source: 'garmin' as const, label: '' }));
    expect(sparseLineOnly(dense, 30, true)).toBe(false);
    const week = Array.from({ length: 7 }, (_, index) => ({ day: `d${index}`, value: index === 0 ? 5 : 0, source: index === 0 ? 'garmin' as const : null, empty: index !== 0, label: '' }));
    expect(sparseLineOnly(week, 7, true)).toBe(false);
    expect(sparseLineOnly(dense.map((point, index) => (index % 5 === 0 ? point : { ...point, source: null, empty: true })), 30, false)).toBe(false);
  });

  it('leads What this data means with the VO2 lines and drops the bar strip when sparse', () => {
    const charts = readFileSync('src/ui/DailyActivity.tsx', 'utf8');
    expect(charts).toContain('meaningLines={chart.latest ? vo2MeaningLines({ chart, age, sex }) : null}');
    expect(charts).toContain('selectVo2HealthCard');
    expect(charts).toContain('vo2FigureText');
    expect(charts).toContain('{drawBars ? (');
  });
});
