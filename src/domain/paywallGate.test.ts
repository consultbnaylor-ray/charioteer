import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import { overrideActive } from '@/domain/entitlementOverride';
import {
  ENTITLEMENT_RETRY_MS,
  ENTITLEMENT_WAIT_MS,
  PAYWALL_CHANGE_HREF,
  entitlementGatePending,
  entitlementRefreshPlan,
  lookupFailed,
  lookupPending,
  paywallChangeRequested,
  paywallRedirectTarget,
  paywallShowsNotNow,
  subscriptionShellLocked,
} from '@/domain/paywallGate';
import { entitlementActive } from '@/domain/subscription';
import {
  clearEntitlement,
  clearEntitlementOverride,
  entitlementOverrideSnapshot,
  entitlementSnapshot,
  refreshEntitlement,
  refreshEntitlementOverride,
} from '@/ui/entitlementStore';

const signedIn = { enabled: true, authed: true, onboarded: true, consentDue: false };

function flags(userId: string) {
  const plan = entitlementSnapshot();
  const comp = entitlementOverrideSnapshot();
  return {
    planLoading: lookupPending(userId, plan.userId, plan.loading),
    planFailed: lookupFailed(userId, plan.userId, plan.failed),
    compLoading: lookupPending(userId, comp.userId, comp.loading),
    compFailed: lookupFailed(userId, comp.userId, comp.failed),
  };
}

function granted(userId: string): boolean {
  const plan = entitlementSnapshot();
  const comp = entitlementOverrideSnapshot();
  const planRow = plan.userId === userId ? plan.row : null;
  const compRow = comp.userId === userId ? activeComp(comp.row) : null;
  return entitlementActive(planRow) || compRow != null;
}

function activeComp(row: { tier: 'standard' | 'pro' | 'max'; expiresAt: string | null } | null) {
  return overrideActive(row) ? row : null;
}

describe('comp paywall gate', () => {
  it('does not redirect a comp-only person when the subscription lookup resolves first', async () => {
    clearEntitlement();
    clearEntitlementOverride();
    await refreshEntitlement('person', async () => null);
    const pending = entitlementGatePending({ enabled: true, ...flags('person'), entitled: granted('person') });
    expect(flags('person').planLoading).toBe(false);
    expect(flags('person').compLoading).toBe(true);
    expect(pending).toBe(true);
    expect(paywallRedirectTarget({ ...signedIn, pathname: '/', changePlan: false, entitled: false, pending })).toBeNull();
    expect(paywallRedirectTarget({ ...signedIn, pathname: '/home', changePlan: false, entitled: false, pending })).toBeNull();

    await refreshEntitlementOverride('person', async () => ({ tier: 'pro', expiresAt: null }));
    const entitled = granted('person');
    const settled = entitlementGatePending({ enabled: true, ...flags('person'), entitled });
    expect(entitled).toBe(true);
    expect(settled).toBe(false);
    expect(paywallRedirectTarget({ ...signedIn, pathname: '/paywall', changePlan: false, entitled, pending: settled })).toBe('/home');
    expect(subscriptionShellLocked({ enabled: true, loading: settled, entitled })).toBe(false);
  });

  it('does not redirect when a lookup fails', async () => {
    clearEntitlement();
    clearEntitlementOverride();
    await refreshEntitlement('person', async () => {
      throw new Error('offline');
    });
    await refreshEntitlementOverride('person', async () => null);
    const plan = entitlementSnapshot();
    expect(plan.failed).toBe(true);
    expect(plan.row).toBeNull();
    expect(plan.loading).toBe(false);
    const pending = entitlementGatePending({ enabled: true, ...flags('person'), entitled: false });
    expect(pending).toBe(true);
    expect(paywallRedirectTarget({ ...signedIn, pathname: '/home', changePlan: false, entitled: false, pending })).toBeNull();
    expect(entitlementRefreshPlan({ sameUser: true, loading: false, failed: true })).toBe('retry');

    clearEntitlement();
    clearEntitlementOverride();
    await refreshEntitlement('person', async () => null);
    await refreshEntitlementOverride('person', async () => {
      throw new Error('offline');
    });
    const compFailed = entitlementGatePending({ enabled: true, ...flags('person'), entitled: false });
    expect(compFailed).toBe(true);
    expect(paywallRedirectTarget({ ...signedIn, pathname: '/', changePlan: false, entitled: false, pending: compFailed })).toBeNull();
    clearEntitlement();
    clearEntitlementOverride();
  });

  it('retries a failed lookup and stops when the person signs out', async () => {
    vi.useFakeTimers();
    try {
      clearEntitlement();
      let calls = 0;
      const done = refreshEntitlement('person', async () => {
        calls += 1;
        throw new Error('offline');
      });
      await done;
      expect(calls).toBe(1);
      expect(entitlementSnapshot().failed).toBe(true);
      await vi.advanceTimersByTimeAsync(ENTITLEMENT_RETRY_MS);
      expect(calls).toBe(2);
      clearEntitlement();
      await vi.advanceTimersByTimeAsync(ENTITLEMENT_RETRY_MS * 3);
      expect(calls).toBe(2);
      expect(entitlementSnapshot().userId).toBeNull();
    } finally {
      clearEntitlement();
      vi.useRealTimers();
    }
  });

  it('sends /paywall home once a comp is active, and stays for ?change=1', () => {
    expect(paywallChangeRequested('1')).toBe(true);
    expect(paywallChangeRequested(['1'])).toBe(true);
    expect(paywallChangeRequested('0')).toBe(false);
    expect(paywallChangeRequested(undefined)).toBe(false);
    const home = { ...signedIn, pathname: '/paywall', entitled: true, pending: false };
    expect(paywallRedirectTarget({ ...home, changePlan: false })).toBe('/home');
    expect(paywallRedirectTarget({ ...home, changePlan: true })).toBeNull();
    expect(paywallRedirectTarget({ ...signedIn, pathname: '/paywall', changePlan: true, entitled: false, pending: false })).toBeNull();
  });

  it('still sends a person with no entitlement to the paywall once both lookups have settled empty', async () => {
    clearEntitlement();
    clearEntitlementOverride();
    await refreshEntitlement('person', async () => null);
    await refreshEntitlementOverride('person', async () => null);
    const pending = entitlementGatePending({ enabled: true, ...flags('person'), entitled: false });
    expect(pending).toBe(false);
    expect(paywallRedirectTarget({ ...signedIn, pathname: '/home', changePlan: false, entitled: false, pending })).toBe('/paywall');
    expect(subscriptionShellLocked({ enabled: true, loading: pending, entitled: false })).toBe(true);
    expect(paywallShowsNotNow({ entitled: false, intentional: false })).toBe(false);
  });

  it('shows Not now for an entitlement or an intentional visit, and keeps the shell unlocked while a lookup is unknown', () => {
    expect(paywallShowsNotNow({ entitled: true, intentional: false })).toBe(true);
    expect(paywallShowsNotNow({ entitled: false, intentional: true })).toBe(true);
    expect(subscriptionShellLocked({ enabled: true, loading: true, entitled: false })).toBe(false);
    expect(subscriptionShellLocked({ enabled: false, loading: false, entitled: false })).toBe(false);
    expect(entitlementRefreshPlan({ sameUser: false, loading: false, failed: false })).toBe('load');
    expect(entitlementRefreshPlan({ sameUser: true, loading: true, failed: false })).toBe('skip');
    expect(entitlementRefreshPlan({ sameUser: true, loading: false, failed: false })).toBe('skip');
    expect(ENTITLEMENT_RETRY_MS).toBe(2_000);
    expect(PAYWALL_CHANGE_HREF).toBe('/paywall?change=1');
  });

  it('a late failure does not wipe a newer subscription result', async () => {
    clearEntitlement();
    let rejectFirst: (error: Error) => void = () => undefined;
    const first = refreshEntitlement('person', () => new Promise((_resolve, reject) => {
      rejectFirst = reject;
    }));
    await refreshEntitlement('person', async () => null);
    rejectFirst(new Error('late'));
    await first;
    expect(entitlementSnapshot().failed).toBe(false);
    expect(entitlementSnapshot().loading).toBe(false);
    expect(entitlementSnapshot().row).toBeNull();
  });

  it('wires the gate, the intentional plan links, and Not now', () => {
    const layout = readFileSync('src/app/_layout.tsx', 'utf8');
    const main = readFileSync('src/app/(main)/_layout.tsx', 'utf8');
    const paywall = readFileSync('src/app/paywall.tsx', 'utf8');
    const hook = readFileSync('src/ui/useEntitlement.ts', 'utf8');
    expect(layout).toContain('paywallRedirectTarget');
    expect(layout).toContain('paywallChangeRequested');
    expect(layout).toContain('entitlement.loading && !entitlement.entitled');
    expect(main).toContain('subscriptionShellLocked');
    expect(main).toContain('subscriptionLocked');
    expect(main).not.toContain('PAYWALL_CHANGE_HREF');
    expect(hook).toContain('entitlementGatePending');
    expect(hook).toContain('entitlementRefreshPlan');
    expect(hook).toContain("action !== 'load'");
    expect(readFileSync('src/ui/entitlementStore.ts', 'utf8')).toContain('ENTITLEMENT_RETRY_MS');
    expect(hook).toContain('compLoading: comp.loading');
    expect(hook).toContain('compFailed: comp.failed');
    expect(paywall).toContain('paywallShowsNotNow');
    // Compulsory subscription: no Not now. Close is only for a subscriber or a deliberate visit.
    expect(paywall).not.toContain('Not now');
    expect(paywall).toContain('canLeave');
    expect(paywall).toContain('accessibilityLabel="Close"');
    // Never a dead end: Try again when plans do not load, Restore, and Sign out, each locked while busy.
    expect(paywall).toContain('label="Try again"');
    expect(paywall).toContain('LOAD_TIMEOUT_MS');
    expect(paywall).toContain('label="Sign out"');
    expect(paywall).toContain('pendingLabel="Signing out"');
    expect(paywall).toContain('TERMS_URL');
    expect(paywall).toContain('PRIVACY_POLICY_URL');
    expect(layout).toContain('ENTITLEMENT_WAIT_MS');
    expect(paywall).toContain('router.canGoBack()');
    expect(ENTITLEMENT_WAIT_MS).toBe(10_000);
    expect(paywall).toContain('Sign out');
    expect(paywall).toContain('Restore Purchases');
    expect(paywall).toContain('Delete account and data');
    for (const path of ['src/app/(main)/subscription.tsx', 'src/ui/AiCreditLine.tsx', 'src/ui/AiLimitCard.tsx']) {
      expect(readFileSync(path, 'utf8')).toContain('PAYWALL_CHANGE_HREF');
    }
  });
});

describe('plan price on the paywall', () => {
  it('makes the store price the biggest text in each plan option', () => {
    const paywall = readFileSync('src/app/paywall.tsx', 'utf8');
    expect(paywall).toContain('fontSize: 26 * theme.scale }}>{amount}');
    expect(paywall).toContain("amount={plan.displayPrice}");
    expect(paywall).toContain("periodPhrase(plan.periodUnit, 'per')");
  });
});

describe('Cancel anytime on monthly plans', () => {
  it('shows Cancel anytime under Standard monthly, Pro and Max, and not under yearly', () => {
    const paywall = readFileSync('src/app/paywall.tsx', 'utf8');
    expect(paywall).toContain("const CANCEL_ANYTIME = 'Cancel anytime';");
    expect(paywall).toContain('new Set([MONTHLY_PRODUCT_ID, PRO_PRODUCT_ID, UNLIMITED_PRODUCT_ID])');
    expect(paywall).not.toMatch(/MONTHLY_PLAN_IDS: ReadonlySet<string> = new Set\([^)]*YEARLY_PRODUCT_ID/);
    expect(paywall).toContain('monthly={MONTHLY_PLAN_IDS.has(plan.id)}');
    expect(paywall).toContain('{monthly ? <T variant="muted">{CANCEL_ANYTIME}</T> : null}');
    // Directly under the plan label, which sits under the price and period.
    expect(paywall.indexOf('{monthly ? <T variant="muted">{CANCEL_ANYTIME}')).toBeGreaterThan(paywall.indexOf('<T variant="muted">{name}</T>'));
  });
});
