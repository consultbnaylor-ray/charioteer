import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  EMPTY_APPLE,
  EMPTY_BOTH,
  EMPTY_GARMIN,
  EMPTY_MANUAL,
  SOURCE_APPLE,
  SOURCE_BOTH,
  SOURCE_GARMIN,
  SOURCE_MANUAL,
  cardSourceFromPoints,
  emptyReadingsLine,
  healthStatDataSource,
  hrvCardsToShow,
  resolvedCardSource,
  sourceLabel,
} from './cardSource';

describe('card source labels', () => {
  it('uses the compact heading pills, all still awaiting Ben’s approval', () => {
    expect(sourceLabel('apple')).toBe(SOURCE_APPLE);
    expect(sourceLabel('garmin')).toBe(SOURCE_GARMIN);
    expect(sourceLabel('both')).toBe(SOURCE_BOTH);
    expect(sourceLabel('manual')).toBe(SOURCE_MANUAL);
    expect(SOURCE_APPLE).toBe('Apple Health');
    expect(SOURCE_GARMIN).toBe('Garmin');
    expect(SOURCE_BOTH).toBe('Apple Health + Garmin');
    expect(SOURCE_MANUAL).toBe('Logged in IronFire');
  });

  it('makes empty states name the source', () => {
    expect(emptyReadingsLine('apple')).toBe(EMPTY_APPLE);
    expect(emptyReadingsLine('garmin')).toBe(EMPTY_GARMIN);
    expect(emptyReadingsLine('both')).toBe(EMPTY_BOTH);
    expect(emptyReadingsLine('manual')).toBe(EMPTY_MANUAL);
    expect(EMPTY_APPLE).toBe('No Apple Health readings yet');
    expect(EMPTY_GARMIN).toBe('No Garmin readings yet');
    expect(EMPTY_BOTH).toBe('No Apple Health or Garmin readings yet');
    expect(EMPTY_MANUAL).toBe('No readings logged yet');
  });

  it('reads the days on the chart, and ignores empty ones', () => {
    expect(cardSourceFromPoints([
      { value: 80, source: 'garmin' },
      { value: 72, source: 'apple' },
    ])).toBe('both');
    expect(cardSourceFromPoints([{ value: 80, source: 'garmin' }])).toBe('garmin');
    expect(cardSourceFromPoints([{ value: 0, source: 'apple', empty: true }, { value: 72, source: 'apple' }])).toBe('apple');
    expect(cardSourceFromPoints([{ value: 0, source: 'garmin' }])).toBeNull();
    expect(resolvedCardSource('both', [])).toBe('both');
    expect(resolvedCardSource('both', [{ value: 80, source: 'garmin' }])).toBe('garmin');
  });

  it('keeps both HRV cards when they have readings, and hides an empty twin', () => {
    expect(hrvCardsToShow({
      garminHasReadings: true,
      garminConnectedEmpty: false,
      appleHasReadings: false,
      appleHasSamples: true,
    })).toEqual({ garmin: 'chart', apple: 'hide' });
    expect(hrvCardsToShow({
      garminHasReadings: true,
      garminConnectedEmpty: false,
      appleHasReadings: true,
      appleHasSamples: true,
    })).toEqual({ garmin: 'chart', apple: 'chart' });
    expect(hrvCardsToShow({
      garminHasReadings: false,
      garminConnectedEmpty: true,
      appleHasReadings: true,
      appleHasSamples: true,
    })).toEqual({ garmin: 'hide', apple: 'chart' });
    expect(hrvCardsToShow({
      garminHasReadings: false,
      garminConnectedEmpty: true,
      appleHasReadings: false,
      appleHasSamples: false,
    })).toEqual({ garmin: 'empty', apple: 'hide' });
    expect(hrvCardsToShow({
      garminHasReadings: false,
      garminConnectedEmpty: false,
      appleHasReadings: false,
      appleHasSamples: true,
    })).toEqual({ garmin: 'hide', apple: 'empty' });
  });

  it('names the usual HealthStatBoard tiles', () => {
    expect(healthStatDataSource('hrv_sdnn')).toBe('apple');
    expect(healthStatDataSource('sleep_hours')).toBe('apple');
    expect(healthStatDataSource('steps')).toBe('both');
    expect(healthStatDataSource('resting_heart_rate')).toBe('both');
    expect(healthStatDataSource('waist')).toBe('manual');
  });

  it('puts the pill under the heading and wires Health Stats, More Garmin Stats, Workouts and Weight', () => {
    const heading = readFileSync('src/ui/ChartSectionHeading.tsx', 'utf8');
    const bars = readFileSync('src/ui/DailyActivity.tsx', 'utf8');
    const board = readFileSync('src/ui/HealthStatBoard.tsx', 'utf8');
    const health = readFileSync('src/app/(main)/health.tsx', 'utf8');
    const empty = readFileSync('src/ui/DailyActivity.tsx', 'utf8');
    expect(heading).toContain('SourcePill');
    expect(heading).toContain('source?: CardSource | null');
    expect(bars).toContain('hrvCardsToShow');
    expect(bars).toContain('source={cardSource}');
    expect(bars).toContain('emptyReadingsLine');
    expect(board).toContain('<SourcePill source={tile.dataSource} />');
    expect(health).toContain("'hrv_sdnn'");
    expect(health).toContain("'steps'");
    expect(health).toContain("'resting_heart_rate'");
    expect(empty).not.toMatch(/<EmptyChart\s*\/>/);
    expect(readFileSync('src/ui/HealthBoard.tsx', 'utf8')).toContain("emptyReadingsLine('apple')");
  });

  it('does not log location or secrets', () => {
    for (const file of ['src/domain/cardSource.ts', 'src/ui/SourcePill.tsx']) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/console\.|latitude|longitude|coords|token|secret|password/i);
    }
  });
});
