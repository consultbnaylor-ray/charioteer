import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  moreGarminStatsMode,
  showAppleOnlyChart,
  showGarminOnlyChart,
  showMoreGarminStatsEntry,
  showSharedChart,
} from './cardVisibility';

describe('empty card visibility', () => {
  it('hides shared and Apple-only charts when they have no readings', () => {
    expect(showSharedChart(true)).toBe(true);
    expect(showSharedChart(false)).toBe(false);
    expect(showAppleOnlyChart(true)).toBe(true);
    expect(showAppleOnlyChart(false)).toBe(false);
  });

  it('hides Garmin-only cards when Garmin is not connected, and when they are empty', () => {
    expect(showGarminOnlyChart(false, true)).toBe(false);
    expect(showGarminOnlyChart(false, false)).toBe(false);
    expect(showGarminOnlyChart(true, false)).toBe(false);
    expect(showGarminOnlyChart(true, true)).toBe(true);
  });

  it('leaves one More Garmin Stats entry only while Garmin is connected, and uses the C1 prompt when it is not', () => {
    expect(showMoreGarminStatsEntry(false)).toBe(false);
    expect(showMoreGarminStatsEntry(true)).toBe(true);
    expect(moreGarminStatsMode(false)).toBe('connect');
    expect(moreGarminStatsMode(true)).toBe('charts');
  });

  it('is wired on Health Stats, More Garmin Stats and Workouts, without rendering placeholder boxes', () => {
    const activity = readFileSync('src/ui/DailyActivity.tsx', 'utf8');
    const health = readFileSync('src/app/(main)/health.tsx', 'utf8');
    const garmin = readFileSync('src/app/(main)/garmin-stats.tsx', 'utf8');
    const workouts = readFileSync('src/app/(main)/workouts.tsx', 'utf8');
    expect(activity).toContain('showSharedChart');
    expect(activity).toContain('showGarminOnlyChart');
    expect(activity).toContain('showMoreGarminStatsEntry');
    expect(activity).not.toContain('garminPlaceholderCharts');
    expect(activity).not.toContain('placeholders.map');
    expect(health).toContain('garminConnected={readings.connected}');
    expect(garmin).toContain('moreGarminStatsMode');
    expect(garmin).toContain('showNever');
    expect(garmin).toContain('<GarminLinkNotice readings={readings} showNever />');
    expect(workouts).toContain('garminConnected={readings.connected}');
  });

  it('does not add unapproved copy, and does not log location or secrets', () => {
    const source = readFileSync('src/domain/cardVisibility.ts', 'utf8');
    expect(source).not.toMatch(/['"][A-Z][^'"]{8,}['"]/);
    expect(source).not.toMatch(/console\.|latitude|longitude|coords|token|secret|password/i);
  });
});
