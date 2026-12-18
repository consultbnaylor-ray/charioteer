import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { backgroundModesForBuild, locationPurposeForBuild, speechOnForProfile } from '@/config/speechProfile';
import { LOCATION_WHEN_IN_USE } from '@/domain/outdoorRoute';

function runShipCheck(profile: string | undefined) {
  const script = join(process.cwd(), 'scripts/assert-patches.mjs');
  const env = { ...process.env };
  if (profile === undefined) delete env.EXPO_PUBLIC_BUILD_PROFILE;
  else env.EXPO_PUBLIC_BUILD_PROFILE = profile;
  return spawnSync(process.execPath, [script], {
    cwd: process.cwd(),
    encoding: 'utf8',
    env,
  });
}

describe('background audio and speech stay separate', () => {
  it('keeps audio on a store profile while speech and the location sentence stay off', () => {
    expect(speechOnForProfile('store', false)).toBe(false);
    expect(speechOnForProfile('testflight', false)).toBe(true);
    expect(backgroundModesForBuild('store', ['location', 'audio'], false)).toEqual(['location', 'audio']);
    expect(backgroundModesForBuild('testflight', ['location', 'audio'], false)).toEqual(['location', 'audio']);
    expect(backgroundModesForBuild('app-store', ['location', 'audio'], false)).toEqual(['location', 'audio']);
    expect(backgroundModesForBuild('production', ['location', 'audio'], false)).toEqual(['location', 'audio']);
    const storePurpose = locationPurposeForBuild('store', LOCATION_WHEN_IN_USE, false);
    expect(storePurpose).not.toContain('spoken');
    expect(storePurpose).toContain('to track your distance and time,');
    expect(locationPurposeForBuild('testflight', LOCATION_WHEN_IN_USE, false)).toBe(LOCATION_WHEN_IN_USE);
    expect(readFileSync('app.config.ts', 'utf8')).toContain('backgroundModesForBuild');
    expect(readFileSync('app.config.ts', 'utf8')).toContain('locationPurposeForBuild');
  });
});

describe('store speech gate', () => {
  it('passes a store profile without speech while the ducking gate is false', () => {
    const result = runShipCheck('store');
    expect(result.status, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(`${result.stdout}`).toContain('Store profile target: speech is off');
  });

  it('exits 1 when the build profile is missing', () => {
    const result = runShipCheck(undefined);
    expect(result.status, result.stderr).toBe(1);
    expect(`${result.stderr}`).toContain('EXPO_PUBLIC_BUILD_PROFILE is missing');
  });

  it('exits 1 when the build profile is unknown', () => {
    const result = runShipCheck('preview');
    expect(result.status, result.stderr).toBe(1);
    expect(`${result.stderr}`).toContain('EXPO_PUBLIC_BUILD_PROFILE is unknown');
  });

  it('passes ship-check for an explicit testflight profile while the gate is false', () => {
    const result = runShipCheck('testflight');
    expect(result.status, `${result.stderr}\n${result.stdout}`).toBe(0);
    expect(`${result.stdout}`).toContain('EXPO_PUBLIC_BUILD_PROFILE=testflight keeps speech');
  });
});
