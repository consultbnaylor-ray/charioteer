import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { APPLE_AND_GARMIN_SOURCE, APPLE_SOURCE, GARMIN_SOURCE } from '@/domain/dailyActivity';
import { weekSourceLine } from '@/ui/todayGlanceLayout';

describe('Today card stack', () => {
  it('merges the week label and the source into one existing line', () => {
    expect(weekSourceLine(GARMIN_SOURCE)).toBe('This week · Garmin');
    expect(weekSourceLine(APPLE_SOURCE)).toBe('This week · Apple Health');
    expect(weekSourceLine(APPLE_AND_GARMIN_SOURCE)).toBe('This week · Apple Health and Garmin');
    expect(weekSourceLine(null)).toBe('This week');
    expect(weekSourceLine('()')).toBe('This week');
  });

  it('stacks every Today tile and draws the week bars across the card', () => {
    const glance = readFileSync('src/ui/TodayGlance.tsx', 'utf8');
    const body = glance.slice(glance.indexOf('return ('), glance.indexOf('<GlanceSheet'));
    const resting = body.indexOf('>Resting HR<');
    const distance = body.indexOf('>Distance<');
    const exercise = body.indexOf('>Exercise minutes<');
    const calories = body.indexOf('>Active calories<');
    const protein = body.indexOf('>Protein<');
    const checkIns = body.indexOf('>Check-ins<');
    expect(resting).toBeGreaterThan(-1);
    expect(distance).toBeGreaterThan(resting);
    expect(exercise).toBeGreaterThan(distance);
    expect(calories).toBeGreaterThan(exercise);
    expect(protein).toBeGreaterThan(calories);
    expect(checkIns).toBeGreaterThan(protein);

    expect(body).not.toContain("flexDirection: distance ? 'row' : 'column'");
    expect(body).not.toContain("flexDirection: 'row', gap: 12");
    expect(body).toContain("flexDirection: 'row', alignItems: 'center', gap: 12");
    expect(body).toContain('weekSourceLine(chartSourceCaption(exerciseWeek))');
    expect(body).toContain('weekSourceLine(chartSourceCaption(calorieWeek))');
    expect(body).toContain('<ChartSlot>');
    expect(body).toContain('width={width}');
    expect(body).not.toContain('>This week<');
    expect(body).not.toContain('{chartSourceCaption(');
  });
});
