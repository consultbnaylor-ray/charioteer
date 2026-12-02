import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  catchUpAppleHealthReads,
  clearHealthUploadFailure,
  healthRefreshNotice,
  heldHealthUploadFailure,
  refreshAppleHealth,
} from '@/health/catchUp';
import { REFRESH_APPLE } from '@/domain/healthRefresh';
import {
  APPLE_HEALTH_PARTIAL_NOTE,
  APPLE_HEALTH_READ_ERROR,
  appleHealthReadFace,
  healthRefreshLogLine,
} from '@/domain/healthUpload';

const syncAppleHealth = vi.hoisted(() => vi.fn());

vi.mock('@/health/sync', () => ({
  syncAppleHealth: (...args: unknown[]) => syncAppleHealth(...args),
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async () => null,
    setItem: async () => undefined,
  },
}));

function hk(code: number, message = 'HKErrorDomain error'): Error {
  return Object.assign(new Error(`${message} ${code}. reading 8421 steps near 51.5,-0.1`), { code });
}

function repo(logs: string[]) {
  const nutrition = { workoutBuckets: {}, activityEnergyKcal: null };
  return {
    getSnapshot: () => ({ profile: { consentHealth: true }, health: [] as { kind: string }[], nutrition }),
    saveHealth: async () => undefined,
    saveBodyComposition: async () => undefined,
    setNutritionSettings: async () => undefined,
    logClientError: async (_screen: string, message: string) => {
      logs.push(message);
      return true;
    },
    subscribe: () => () => undefined,
  } as never;
}

describe('Apple Health read failures', () => {
  beforeEach(() => {
    syncAppleHealth.mockReset();
    clearHealthUploadFailure();
  });

  it('logs the kind and the HealthKit code, without the reading', () => {
    const line = healthRefreshLogLine('read', [{ kind: 'steps', error: hk(5) }]);
    expect(line).toBe('read: steps 5');
    expect(line).not.toMatch(/8421|51\.5|steps near|gps|latitude/i);
    const locked = healthRefreshLogLine('read', [{
      kind: 'sleep_hours',
      error: new Error('Protected health data is inaccessible'),
    }]);
    expect(locked).toBe('read: sleep_hours 6');
    expect(healthRefreshLogLine('read', new Error('HKError timeout reading 8421 steps, heart 72'))).toBe('read: timeout');
  });

  it('shows the red error only when nothing was read, and the details line for a partial read', () => {
    expect(APPLE_HEALTH_PARTIAL_NOTE).toBe('Some readings were unavailable just now.');
    const partial = appleHealthReadFace([{ kind: 'steps', error: hk(5) }], 6);
    expect(partial).toEqual({ error: null, detail: APPLE_HEALTH_PARTIAL_NOTE, quiet: false });
    const none = appleHealthReadFace(
      ['steps', 'sleep_hours', 'resting_heart_rate'].map((kind) => ({ kind, error: hk(5) })),
      3,
    );
    expect(none).toEqual({ error: APPLE_HEALTH_READ_ERROR, detail: null, quiet: false });
    const locked = appleHealthReadFace(
      ['steps', 'sleep_hours'].map((kind) => ({ kind, error: hk(6) })),
      2,
    );
    expect(locked).toEqual({ error: null, detail: null, quiet: true });

    const card = readFileSync('src/ui/AppleHealthCard.tsx', 'utf8');
    const body = card.slice(card.indexOf('return ('));
    const errorAt = body.indexOf('<ErrorNote>{refreshError}</ErrorNote>');
    const detailsAt = body.indexOf('{details ?');
    expect(errorAt).toBeGreaterThan(-1);
    expect(detailsAt).toBeGreaterThan(errorAt);
    expect(body.slice(errorAt, detailsAt)).not.toContain('refreshDetail');
    expect(body.slice(detailsAt)).toContain('{refreshDetail ? <T variant="muted">{refreshDetail}</T> : null}');
  });

  it('returns the other kinds from a partial read and does not hold that failure', async () => {
    const logs: string[] = [];
    syncAppleHealth.mockResolvedValue({
      ok: true,
      samples: [{ kind: 'resting_heart_rate', value: 55, unit: 'bpm', recordedOn: '2026-12-01', source: 'healthkit' }],
      activeEnergyKcal: null,
      failedKinds: [{ kind: 'steps', error: hk(5, 'reading 8421 steps') }],
      attempted: 4,
    });
    const result = await refreshAppleHealth(repo(logs), { authorize: false });
    expect(result).toMatchObject({ ok: true, detail: APPLE_HEALTH_PARTIAL_NOTE });
    expect(logs).toContain('read: steps 5');
    expect(logs.join('\n')).not.toMatch(/8421|51\.5/);
    expect(heldHealthUploadFailure()).toBeNull();
  });

  it('shows the read error when every kind failed, and a later success clears it', async () => {
    const logs: string[] = [];
    const sink = repo(logs);
    syncAppleHealth.mockResolvedValueOnce({
      ok: true,
      samples: [],
      activeEnergyKcal: null,
      failedKinds: [
        { kind: 'steps', error: hk(5) },
        { kind: 'sleep_hours', error: hk(5) },
      ],
      attempted: 2,
    });
    const failed = await catchUpAppleHealthReads(sink, {
      ensureReads: async () => 'current',
      refresh: (target, options) => refreshAppleHealth(target, options),
    });
    expect(failed.error).toBe(APPLE_HEALTH_READ_ERROR);
    expect(failed.reason).toBeNull();
    expect(healthRefreshNotice().cleared).toBe(false);
    expect(healthRefreshNotice().error).toBe(APPLE_HEALTH_READ_ERROR);
    expect(heldHealthUploadFailure()).toBeNull();
    expect(logs.some((line) => line.includes('steps') && line.includes('5'))).toBe(true);

    syncAppleHealth.mockResolvedValueOnce({
      ok: true,
      samples: [],
      activeEnergyKcal: null,
      failedKinds: [],
      attempted: 2,
    });
    const again = await catchUpAppleHealthReads(sink, {
      ensureReads: async () => 'current',
      refresh: (target, options) => refreshAppleHealth(target, options),
    });
    expect(again.error).toBeNull();
    expect(again.imported).toBe(true);
    expect(healthRefreshNotice().cleared).toBe(true);
    expect(healthRefreshNotice().error).toBeNull();
  });

  it('shares one in-flight promise across concurrent refreshes', async () => {
    let release: (value: unknown) => void = () => undefined;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    syncAppleHealth.mockImplementation(() => gate);
    const sink = repo([]);
    const first = refreshAppleHealth(sink, { authorize: false });
    const second = refreshAppleHealth(sink, { authorize: false });
    expect(second).toBe(first);
    await vi.waitFor(() => {
      expect(syncAppleHealth).toHaveBeenCalledTimes(1);
    });
    release({ ok: true, samples: [], activeEnergyKcal: null, failedKinds: [], attempted: 2 });
    await expect(first).resolves.toMatchObject({ ok: true });
    await expect(second).resolves.toMatchObject({ ok: true });
    expect(syncAppleHealth).toHaveBeenCalledTimes(1);
  });

  it('puts Refresh Apple Health on the shared manual refresh', () => {
    expect(REFRESH_APPLE).toBe('Refresh Apple Health');
    const card = readFileSync('src/ui/AppleHealthCard.tsx', 'utf8');
    expect(card).toContain('label={REFRESH_APPLE}');
    expect(card).toContain('tone="primary"');
    expect(card).toContain('pending={refreshing}');
    expect(card).toContain('disabled={refreshing}');
    expect(card).toContain('onPress={onRefresh}');
    expect(card.indexOf('{line}')).toBeLessThan(card.indexOf('label={REFRESH_APPLE}'));
    expect(card.indexOf('label={REFRESH_APPLE}')).toBeLessThan(card.indexOf('label={APPLE_HEALTH_DETAILS}'));

    const screen = readFileSync('src/app/(main)/health.tsx', 'utf8');
    const props = screen.slice(screen.indexOf('<AppleHealthCard'), screen.indexOf('/>', screen.indexOf('<AppleHealthCard')));
    expect(props).toContain('onRefresh={() => void manual.run()}');
    expect(props).toContain('refreshing={manual.refreshing}');
    expect(screen).toContain('useManualHealthRefresh');
    expect(screen).toContain('subscribeHealthRefresh');
    expect(screen).toContain('if (next.cleared)');
    expect(screen).toContain('setRefreshError(null)');

    const hook = readFileSync('src/ui/HealthRefresh.tsx', 'utf8');
    expect(hook).toContain('refreshAppleHealth(repo, { authorize: false })');
    const background = readFileSync('src/health/background.ios.ts', 'utf8');
    expect(background).toContain('refreshAppleHealth(repo, { authorize: false })');
    const refresh = readFileSync('src/health/catchUp.ts', 'utf8');
    expect(refresh).toContain('if (refreshInFlight) return refreshInFlight');
    expect(refresh).toContain('if (!refreshed.readFailure) holdHealthUploadFailure');
  });
});
