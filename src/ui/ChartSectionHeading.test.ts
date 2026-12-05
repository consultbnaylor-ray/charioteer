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

    expect(reading).toContain('<ChartSectionHeading source={source} garminModel={garminModel}>{title}</ChartSectionHeading>');
    expect(reading).not.toContain('<T variant="label">{title}</T>');

    expect(activity).toContain('<ChartSectionHeading icon={icon} divider={divider} source={cardSource}>{title}</ChartSectionHeading>');
    expect(activity).not.toContain('<IconLabel name={icon}>{title}</IconLabel>');
    expect(activity).toContain('activityTitleIcon(title)');
    expect(activity).toMatch(/if \(detailsOnly\)[\s\S]*gap: 22/);

    expect(history).toContain('borderTopWidth: 1');
    expect(history).toContain('borderTopColor: theme.colors.line');
    expect(history).toContain('gap: 20');
    expect(list).toContain('<ChartSectionHeading>Difficulty</ChartSectionHeading>');
    expect(traces).toContain('<ChartSectionHeading source={source} garminModel={garminModel}>{title}</ChartSectionHeading>');
    expect(traces).not.toContain('<T variant="label">{title}</T>');
  });

  it('uses the shared heading with a divider above Check-in, Nutrition and Health graphs', () => {
    const heading = readFileSync('src/ui/ChartSectionHeading.tsx', 'utf8');
    const figures = readFileSync('src/ui/MeasuredFigure.tsx', 'utf8');
    const checkIn = readFileSync('src/ui/CheckInWeek.tsx', 'utf8');
    const nutrition = readFileSync('src/ui/NutritionCharts.tsx', 'utf8');
    const health = readFileSync('src/ui/HealthBoard.tsx', 'utf8');

    expect(heading).toContain('borderTopWidth: 1');
    expect(heading).toContain('borderTopColor: theme.colors.line');
    expect(heading).toContain('paddingTop: 20');

    expect(figures).not.toContain('<T variant="label">{label}</T>');
    expect(figures).toContain('<ChartSectionHeading divider={divider}>{label}</ChartSectionHeading>');

    expect(checkIn).toContain('<ChartSectionHeading divider>{label}</ChartSectionHeading>');
    expect(checkIn).toContain('<MeasureRingView label="Mood" ring={moodFigure(latest.mood)} divider />');
    expect(checkIn).toContain('<MeasureBarsView label="Mood and craving" divider');

    expect(nutrition).toContain('<ChartSectionHeading divider>Protein, carbohydrate and fat</ChartSectionHeading>');
    expect(nutrition).toContain('<ChartSectionHeading divider>{title}</ChartSectionHeading>');
    expect(nutrition).toContain('<ChartSectionHeading compact>{label}</ChartSectionHeading>');

    expect(health).toContain('<ChartSectionHeading divider>Waist</ChartSectionHeading>');
    expect(health).toContain('<ChartSectionHeading divider={measurements != null} source="apple">{label}</ChartSectionHeading>');
  });
});
