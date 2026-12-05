import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import type { NewHealthSample } from '@/data/types';
import {
  APPLE_HEALTH_READ_ERROR,
  HEALTH_UPLOAD_CHUNK,
  HEALTH_UPLOAD_DAYS,
  HealthUploadError,
  chunkHealthRows,
  healthRefreshLogLine,
  healthRowsToUpload,
  saveHealthByKind,
  shiftIsoDay,
} from './healthUpload';

function sample(day: string, value: number, extra: Partial<NewHealthSample> = {}): NewHealthSample {
  return { kind: 'steps', value, unit: 'steps', recordedOn: day, source: 'healthkit', ...extra };
}

describe('health refresh upload', () => {
  it('sends the full read once, then only new or changed rows from the last 14 days, in chunks of 300', () => {
    const today = '2026-10-21';
    const year = Array.from({ length: 650 }, (_, index) => sample(shiftIsoDay('2024-01-01', index), index + 1));
    const first = healthRowsToUpload(year, { firstImport: true, today, stored: [] });
    expect(first).toHaveLength(650);
    expect(HEALTH_UPLOAD_DAYS).toBe(14);
    expect(HEALTH_UPLOAD_CHUNK).toBe(300);
    expect(chunkHealthRows(first).map((chunk) => chunk.length)).toEqual([300, 300, 50]);

    const earliest = shiftIsoDay(today, 1 - HEALTH_UPLOAD_DAYS);
    expect(earliest).toBe('2026-10-08');
    const stored = [sample('2026-10-21', 10), sample('2026-10-20', 8), sample(earliest, 4, { unit: 'count' })];
    const next = healthRowsToUpload([
      sample('2026-10-21', 10),
      sample('2026-10-20', 9),
      sample('2026-10-19', 4),
      sample(earliest, 4),
      sample('2026-10-07', 3),
      sample('2026-10-01', 99),
    ], { firstImport: false, today, stored });
    expect(next.map((row) => `${row.recordedOn}:${row.value}:${row.unit}`)).toEqual([
      '2026-10-20:9:steps',
      '2026-10-19:4:steps',
      '2026-10-08:4:steps',
    ]);
  });

  it('names a Health read failure and logs the step and error type without the values', () => {
    expect(APPLE_HEALTH_READ_ERROR).toBe("Apple Health couldn't be read");
    const line = healthRefreshLogLine('read', new Error('HKError timeout reading 8421 steps, heart 72'));
    expect(line).toBe('read: timeout');
    expect(line).not.toMatch(/\d|steps|heart/);
    expect(healthRefreshLogLine('upload', new Error('The request timed out'))).toBe('upload: offline');
    const refresh = readFileSync('src/health/catchUp.ts', 'utf8');
    const readTry = refresh.indexOf('await reportHealthRefresh(repo, \'read\'');
    const uploadTry = refresh.indexOf('await reportHealthRefresh(repo, \'upload\'');
    expect(readTry).toBeGreaterThan(0);
    expect(uploadTry).toBeGreaterThan(readTry);
    expect(refresh).toContain('healthRowsToUpload');
    expect(refresh).toContain('APPLE_HEALTH_READ_ERROR');
    expect(refresh).not.toMatch(/logClientError\([^)]*samples|logClientError\([^)]*value/);
    const screen = readFileSync('src/app/(main)/health.tsx', 'utf8');
    expect(screen).toContain('refreshAppleHealth(repo)');
    expect(screen).not.toContain('saveHealth(result.samples)');
  });

  it('keeps going when one kind is outside the allowed set, and logs the check without the reading', async () => {
    const rows = [
      sample('2026-12-01', 42, { kind: 'vo2_max', unit: 'ml/kg/min' }),
      sample('2026-12-01', 1800, { kind: 'distance_walk_run_m', unit: 'm' }),
      { kind: 'not_a_kind', value: 99, unit: 'count', recordedOn: '2026-12-01', source: 'healthkit' as const },
      sample('2026-12-02', 8000),
    ];
    const written: string[] = [];
    const rejected = new Set(['distance_walk_run_m', 'not_a_kind']);
    const result = await saveHealthByKind(rows, async (chunk) => {
      const kinds = new Set(chunk.map((row) => row.kind));
      expect(kinds.size).toBe(1);
      const kind = chunk[0]?.kind ?? '';
      written.push(kind);
      if (rejected.has(kind)) {
        throw Object.assign(
          new Error('new row for relation "health_samples" violates check constraint "health_samples_kind_check"'),
          { code: '23514', details: 'Failing row contains (user-1, 1800, heart 72).' },
        );
      }
    });
    expect(written).toEqual(['vo2_max', 'distance_walk_run_m', 'not_a_kind', 'steps']);
    expect(result.savedKinds).toEqual(['vo2_max', 'steps']);
    expect(result.failures.map((failure) => failure.kind)).toEqual(['distance_walk_run_m', 'not_a_kind']);
    expect(result.stoppedEarly).toBe(false);

    const upload = new HealthUploadError(result.failures, result.savedKinds, result.stoppedEarly);
    const line = healthRefreshLogLine('upload', upload);
    expect(line).toBe('upload: 23514 health_samples_kind_check distance_walk_run_m; 23514 health_samples_kind_check not_a_kind');
    expect(line).not.toContain('1800');
    expect(line).not.toContain('heart');
    expect(line).not.toContain('user-1');
    expect(line).not.toContain('Failing row');

    const refresh = readFileSync('src/health/catchUp.ts', 'utf8');
    expect(refresh).toContain('error.savedKinds');
    expect(refresh).toContain('fullWindowKinds.filter');
    expect(refresh).toContain('delete nextMarkers[kind]');
    const repo = readFileSync('src/data/supabase-repository.ts', 'utf8');
    const save = repo.slice(repo.indexOf('async saveHealth'), repo.indexOf('async setInterestSelected'));
    expect(save).toContain('saveHealthByKind(samples');
    expect(save).toContain('new HealthUploadError');
    const screen = readFileSync('src/app/(main)/health.tsx', 'utf8');
    expect(screen).toContain('manual.error === APPLE_HEALTH_REFRESH_ERROR ? null : manual.error');
    expect(screen).toContain('refreshDetail={appleCardReason}');
    const card = readFileSync('src/ui/AppleHealthCard.tsx', 'utf8');
    expect(card.indexOf('<ErrorNote>{refreshError}</ErrorNote>')).toBeLessThan(card.indexOf('{refreshDetail ?'));
  });
});
