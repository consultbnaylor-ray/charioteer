import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { buildVo2HealthChart } from '@/domain/vo2HealthChart';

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

  it('is drawn on Health Stats with the get-readings steps when empty', () => {
    const health = readFileSync('src/app/(main)/health.tsx', 'utf8');
    const charts = readFileSync('src/ui/DailyActivity.tsx', 'utf8');
    expect(health).toContain('healthVo2Samples={vo2Samples}');
    expect(charts).toContain('title="VO2 max"');
    expect(charts).toContain("garminGetReadingSteps('vo2'), VO2_APPLE_STEP");
    expect(charts).toContain('<ChartSectionHeading icon={icon} divider={divider}>{title}</ChartSectionHeading>');
  });
});
