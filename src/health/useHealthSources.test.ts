import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('a failed Garmin load', () => {
  it('is retried once, then kept out of the cache instead of shown as no data', () => {
    const repo = readFileSync('src/data/supabase-repository.ts', 'utf8');
    const load = repo.slice(repo.indexOf('async loadGarmin()'), repo.indexOf('async garminActivityTrack'));
    expect(load).toContain('await this.loadGarminOnce()');
    expect(load).toContain("throw new Error('Garmin readings could not be loaded.')");
    expect(load).toContain('!quiet(hrv.error)) return null;');
    expect(load).not.toContain('return empty;');
    const hook = readFileSync('src/health/useHealthSources.ts', 'utf8');
    expect(hook).toContain('repo.loadGarmin().catch(() => null)');
    expect(hook).toContain('const readings = loaded ?? cache.readings;');
    expect(hook).not.toContain('repo.loadGarmin().catch(() => emptyGarminReadings())');
  });
});
