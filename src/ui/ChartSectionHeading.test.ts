import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

describe('chart section headings', () => {
  it('uses one shared prominent heading for every graph on the Workouts and More Garmin Stats pages', () => {
    const heading = readFileSync('src/ui/ChartSectionHeading.tsx', 'utf8');
    const typography = readFileSync('src/ui/ui.tsx', 'utf8');
    const reading = readFileSync('src/ui/ReadingChart.tsx', 'utf8');
    const activity = readFileSync('src/ui/DailyActivity.tsx', 'utf8');
    const history = readFileSync('src/ui/WorkoutHistoryCharts.tsx', 'utf8');
    const list = readFileSync('src/ui/WorkoutList.tsx', 'utf8');
    const traces = readFileSync('src/ui/WorkoutTraceCharts.tsx', 'utf8');

    expect(heading).toContain('accessibilityRole="header"');
    expect(heading).toContain('fontSize: 22 * theme.scale');
    expect(heading).toContain('lineHeight: 28 * theme.scale');
    expect(heading).toContain('letterSpacing: 0');
    expect(heading).toContain("textTransform: 'none'");
    expect(heading).toContain('theme.font.display');
    expect(heading).toContain('theme.colors.ink');
    expect(heading).not.toMatch(/letterSpacing:\s*1/);
    expect(typography).toContain('accessibilityRole={accessibilityRole}');

    expect(reading).toContain('<ChartSectionHeading>{title}</ChartSectionHeading>');
    expect(reading).not.toContain('<T variant="label">{title}</T>');

    expect(activity).toContain('<ChartSectionHeading icon={icon}>{title}</ChartSectionHeading>');
    expect(activity).not.toContain('<IconLabel name={icon}>{title}</IconLabel>');
    expect(activity).toContain('activityTitleIcon(title)');
    expect(activity).toMatch(/if \(detailsOnly\)[\s\S]*gap: 22/);

    expect(history).toContain('borderTopWidth: 1');
    expect(history).toContain('borderTopColor: theme.colors.line');
    expect(history).toContain('gap: 20');
    expect(list).toContain('<ChartSectionHeading>Difficulty</ChartSectionHeading>');
    expect(traces).toContain('<ChartSectionHeading>{title}</ChartSectionHeading>');
    expect(traces).not.toContain('<T variant="label">{title}</T>');
  });
});
