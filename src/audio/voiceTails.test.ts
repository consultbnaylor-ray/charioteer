import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import manifest from '@/features/routines/zaganCueManifest.json';

/**
 * Every Zagan voice clip must end with at least 0.3 s of quiet after its last sound, and its last word must fade out
 * rather than stop dead. Until December 2026 the encoder cut the quiet end of the final phoneme (the "th" of mouth,
 * the "s" of breaths) and padded digital silence after the cut, so the last letter or two of every line went missing.
 *
 * The audio itself is measured by scripts/zagan-audio/check_tails.py, which writes assets/audio/voice-tails.json.
 * This test checks that JSON passes and that it was made from the clips in the repo now (sha256), so a clip
 * re-encoded or added without re-running the checker fails here.
 */
type Tail = { durationMs: number; tailMs: number; endLevelDb: number; deadStop: boolean; sha256: string };

const DIRS = ['assets/audio/wimhof-zagan', 'assets/audio/routines-zagan'];
const MIN_TAIL_MS = 300;
/** Kept in step with KNOWN_DEAD_STOP in scripts/zagan-audio/check_tails.py. Re-encode from the raw take, then remove. */
const KNOWN_DEAD_STOP = new Set([
  // Added with the home-gym HIIT (eb1c28e); its raw take is not on file, so it still has the old trimmed ending.
  'assets/audio/routines-zagan/name-skater-jumps.m4a',
]);

const tails = JSON.parse(readFileSync('assets/audio/voice-tails.json', 'utf8')) as Record<string, Tail>;
const files = DIRS.flatMap((dir) => readdirSync(dir).filter((name) => name.endsWith('.m4a')).map((name) => `${dir}/${name}`));

function m4aDurationMs(path: string): number {
  const buf = readFileSync(path);
  const at = buf.indexOf('mvhd');
  const version = buf[at + 4];
  const timescale = version === 1 ? buf.readUInt32BE(at + 8 + 16) : buf.readUInt32BE(at + 8 + 8);
  const duration = version === 1 ? Number(buf.readBigUInt64BE(at + 8 + 20)) : buf.readUInt32BE(at + 8 + 12);
  return (duration / timescale) * 1000;
}

describe('Zagan voice clip endings', () => {
  it('measures every clip in the repo, and nothing else', () => {
    expect(files.length).toBeGreaterThan(100);
    expect(Object.keys(tails).sort()).toEqual([...files].sort());
  });

  it.each(files)('%s was measured as it is now', (path) => {
    expect(createHash('sha256').update(readFileSync(path)).digest('hex'), 'run python3 scripts/zagan-audio/check_tails.py').toBe(tails[path]?.sha256);
    expect(Math.abs(m4aDurationMs(path) - tails[path]!.durationMs)).toBeLessThan(30);
  });

  it.each(files)('%s ends with at least 0.3 s of quiet and does not stop dead', (path) => {
    expect(tails[path]!.tailMs).toBeGreaterThanOrEqual(MIN_TAIL_MS);
    if (!KNOWN_DEAD_STOP.has(path)) expect(tails[path]!.deadStop).toBe(false);
  });

  it('every Wim Hof clip is free of the old cut', () => {
    for (const path of files.filter((file) => file.includes('wimhof-zagan'))) expect(tails[path]!.deadStop).toBe(false);
  });

  it('the routines manifest lengths match the clips (the cue player times its safety stop from them)', () => {
    for (const clip of Object.values(manifest.clips as Record<string, { file: string; durationMs: number }>)) {
      expect(Math.abs(clip.durationMs - tails[`assets/audio/routines-zagan/${clip.file}`]!.durationMs)).toBeLessThan(30);
    }
  });
});
