import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { checkInWeekStart, RECENT_CHECK_IN_COUNT, splitRecentCheckIns } from './checkIns';

function at(day: string, time = '09:00') {
  return { id: `${day}-${time}`, createdAt: new Date(`${day}T${time}:00`).toISOString() };
}

describe('recent check-ins list', () => {
  it('shows the latest five and nothing older when there are five or fewer', () => {
    const five = ['2026-11-29', '2026-11-28', '2026-11-27', '2026-11-26', '2026-11-25'].map((day) => at(day));
    const split = splitRecentCheckIns(five);
    expect(RECENT_CHECK_IN_COUNT).toBe(5);
    expect(split.recent).toHaveLength(5);
    expect(split.older).toEqual([]);
    expect(splitRecentCheckIns(five.slice(0, 2)).older).toEqual([]);
  });

  it('groups older check-ins by Monday week, newest week and newest entry first', () => {
    const rows = [
      at('2026-11-10'),
      at('2026-11-29'),
      at('2026-11-28'),
      at('2026-11-27'),
      at('2026-11-26'),
      at('2026-11-25'),
      at('2026-11-24', '08:00'),
      at('2026-11-24', '20:00'),
      at('2026-11-23'),
      at('2026-11-22'),
      at('2026-11-16'),
    ];
    const { recent, older } = splitRecentCheckIns(rows);
    expect(recent.map((row) => row.id)).toEqual(['2026-11-29-09:00', '2026-11-28-09:00', '2026-11-27-09:00', '2026-11-26-09:00', '2026-11-25-09:00']);
    expect(older.map((week) => week.heading)).toEqual(['Week of 23 Nov 2026', 'Week of 16 Nov 2026', 'Week of 9 Nov 2026']);
    expect(older[0].items.map((row) => row.id)).toEqual(['2026-11-24-20:00', '2026-11-24-08:00', '2026-11-23-09:00']);
    expect(older[1].items.map((row) => row.id)).toEqual(['2026-11-22-09:00', '2026-11-16-09:00']);
    expect(older.flatMap((week) => week.items)).toHaveLength(rows.length - 5);
  });

  it('starts weeks on Monday', () => {
    expect(checkInWeekStart(at('2026-11-29').createdAt)).toBe('2026-11-23');
    expect(checkInWeekStart(at('2026-11-23').createdAt)).toBe('2026-11-23');
  });

  it('hides See more unless older check-ins exist, and uses the prominent heading for Recent', () => {
    const screen = readFileSync('src/app/(main)/check-in.tsx', 'utf8');
    expect(screen).toContain('<ChartSectionHeading divider>Recent</ChartSectionHeading>');
    expect(screen).not.toContain('<T variant="label">Recent</T>');
    expect(screen).toMatch(/older\.length > 0 \? \([\s\S]*'See more'/);
    expect(screen).not.toContain('checkIns.slice(0, 8)');
  });
});
