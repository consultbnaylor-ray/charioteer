import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { REFRESH_GARMIN_RUNNING, refreshedAtLine } from '@/domain/recordedRoutes';

describe('Refresh Garmin on the Garmin connected cards', () => {
  it('sits under Garmin connected and above About Garmin on Health', () => {
    const tip = readFileSync('src/ui/GarminTip.tsx', 'utf8');
    const button = '<GarminRefreshButton connected tone="primary" pendingLabel={REFRESH_GARMIN_RUNNING} onRefreshed={reload} />';
    expect(tip).toContain(button);
    expect(tip.indexOf('<T>{GARMIN_CONNECTED_LABEL}</T>')).toBeLessThan(tip.indexOf(button));
    expect(tip.indexOf(button)).toBeLessThan(tip.indexOf('title="About Garmin"'));
  });

  it('is on the You tab Garmin card too', () => {
    const row = readFileSync('src/ui/GarminConnectRow.tsx', 'utf8');
    expect(row).toContain('{connected ? <GarminRefreshButton connected tone="primary" pendingLabel={REFRESH_GARMIN_RUNNING} onRefreshed={reload} /> : null}');
    expect(row.indexOf('<GarminRefreshButton')).toBeLessThan(row.indexOf('title="About Garmin"'));
  });

  it('reuses the More Garmin Stats refresh path and reloads after success', () => {
    const card = readFileSync('src/ui/GarminRefreshCard.tsx', 'utf8');
    const hook = readFileSync('src/health/useSourceRefresh.ts', 'utf8');
    expect(card).toContain("useSourceRefresh({ apple: false, garmin: connected, noun: 'activity', keys })");
    expect(card).toContain('<GarminRefreshButton connected={connected} />');
    expect(card).toContain('disabled={refresh.refreshing}');
    expect(card).toContain('done.current?.()');
    expect(hook).toContain('setUpdatedAt(new Date())');
    expect(hook).toContain('reloadHealthSourcesNow');
    expect(readFileSync('src/ui/useGarminConnect.ts', 'utf8')).toContain('reload: load');
    expect(REFRESH_GARMIN_RUNNING).toBe('Refreshing…');
    expect(refreshedAtLine('18:25')).toBe('Updated 18:25');
  });
});
