import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { APPLE_AND_GARMIN_SOURCE, APPLE_SOURCE, GARMIN_SOURCE } from '@/domain/dailyActivity';
import { distanceGlanceLines, fittedCaptionSize, weekSourceLine } from '@/ui/todayGlanceLayout';

describe('Today tiles', () => {
  it('merges the week label and the source into one existing line', () => {
    expect(weekSourceLine(GARMIN_SOURCE)).toBe('This week · Garmin');
    expect(weekSourceLine(APPLE_SOURCE)).toBe('This week · Apple Health');
    expect(weekSourceLine(APPLE_AND_GARMIN_SOURCE)).toBe('This week · Apple Health and Garmin');
    expect(weekSourceLine(null)).toBe('This week');
    expect(weekSourceLine('()')).toBe('This week');
  });

  it('keeps the best-day wording on two rows and shrinks it to a half tile', () => {
    expect(distanceGlanceLines('Best day 10.4 km on Sun 29 Nov. Today 1.6 km so far.')).toEqual([
      'Best day 10.4 km on Sun 29 Nov.',
      'Today 1.6 km so far.',
    ]);
    expect(distanceGlanceLines('Best day 8.2 km on Sat 28 Nov. Today 2.4 km so far.')).toEqual([
      'Best day 8.2 km on Sat 28 Nov.',
      'Today 2.4 km so far.',
    ]);
    expect(distanceGlanceLines('Best day 10.4 km on Sun 29 Nov.')).toEqual([
      'Best day 10.4 km on Sun 29 Nov.',
    ]);
    const best = 'Best day 10.4 km on Sun 29 Nov.';
    const today = 'Today 1.6 km so far.';
    for (const box of [133, 141]) {
      const bestSize = fittedCaptionSize(best, box, 15, 2);
      const todaySize = fittedCaptionSize(today, box, 15, 1);
      expect(best.length * bestSize * 0.62).toBeLessThanOrEqual(box * 2 + 0.01);
      expect(today.length * todaySize * 0.62).toBeLessThanOrEqual(box + 0.01);
      expect(bestSize).toBeLessThanOrEqual(15);
      expect(todaySize).toBeLessThanOrEqual(15);
    }
    const large = fittedCaptionSize(best, 133, 15 * 1.32 * 2, 2);
    expect(best.length * large * 0.62).toBeLessThanOrEqual(133 * 2 + 0.01);
    expect(large).toBeLessThan(15 * 1.32 * 2);
  });

  it('pairs Resting with Distance and Protein with Check-ins, and keeps the week bars full width', () => {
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

    expect(body.match(/flexDirection: 'row', alignItems: 'stretch', gap: 12/g)).toHaveLength(2);
    expect(body.match(/flex: 1, minWidth: 0/g)?.length).toBeGreaterThanOrEqual(4);
    expect(body).toContain("alignItems: 'stretch'");
    expect(body).toContain('distanceGlanceLines(distance.line)');
    expect(body).toContain('<EmptyActivity');
    expect(body).not.toContain('{exerciseTotal > 0 ?');
    expect(body).not.toContain('{calorieTotal > 0 ?');
    const distanceTile = body.slice(body.indexOf('>Distance<'), body.indexOf('>Exercise minutes<'));
    const exerciseTile = body.slice(body.indexOf('>Exercise minutes<'), body.indexOf('>Active calories<'));
    const calorieTile = body.slice(body.indexOf('>Active calories<'), body.indexOf('>Protein<'));
    expect(distanceTile).toContain('EmptyActivity');
    expect(exerciseTile).toContain('EmptyActivity');
    expect(calorieTile).toContain('EmptyActivity');
    expect(distanceTile).not.toContain(': null');
    expect(body).toContain('lines={index === 0 ? 2 : 1}');
    expect(body).not.toContain("flexDirection: distance ? 'row' : 'column'");
    expect(body).toContain('weekSourceLine(chartSourceCaption(exerciseWeek))');
    expect(body).toContain('weekSourceLine(chartSourceCaption(calorieWeek))');
    expect(body).toContain('<ChartSlot>');
    expect(body).toContain('width={width}');
    expect(body).not.toContain('>This week<');
    expect(body).not.toContain('{chartSourceCaption(');
  });
});
