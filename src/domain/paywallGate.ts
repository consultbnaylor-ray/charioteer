import { paywallRequired, routeAllowedWithoutSubscription } from '@/domain/subscription';

/** Opens the plans screen on purpose. The launch gate does not use this. */
export const PAYWALL_CHANGE_HREF = '/paywall?change=1';

/** How long to wait before repeating a lookup that failed. The gate stays pending. */
export const ENTITLEMENT_RETRY_MS = 2_000;

/** How long the opening screen waits for the plan lookup before the gate decides with what it has. */
export const ENTITLEMENT_WAIT_MS = 10_000;

/**
 * True while the paywall gate still does not know. Either lookup in flight, or a failed
 * lookup, keeps this true until a subscription or a comp grants access. A failure is
 * never read as "no plan". Once either source has granted access, the other lookup
 * can finish or retry without holding the gate.
 */
export function entitlementGatePending(input: {
  enabled: boolean;
  planLoading: boolean;
  planFailed: boolean;
  compLoading: boolean;
  compFailed: boolean;
  entitled: boolean;
}): boolean {
  if (!input.enabled || input.entitled) return false;
  return input.planLoading || input.compLoading || input.planFailed || input.compFailed;
}

/** The signed-in person opened the plans screen themselves (?change=1). */
export function paywallChangeRequested(value: string | string[] | undefined): boolean {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === '1';
}

/** Not now. A first-run person with no entitlement does not get it. */
export function paywallShowsNotNow(input: { entitled: boolean; intentional: boolean }): boolean {
  return input.entitled || input.intentional;
}

/**
 * Where the shell goes for the subscription gate. Null means stay.
 * Pending and not yet entitled never redirects. An entitled person on /paywall
 * goes home unless they opened the screen to change plan.
 */
export function paywallRedirectTarget(input: {
  pathname: string;
  changePlan: boolean;
  enabled: boolean;
  authed: boolean;
  onboarded: boolean;
  consentDue: boolean;
  entitled: boolean;
  pending: boolean;
}): '/paywall' | '/home' | null {
  if (!input.authed || !input.onboarded || input.consentDue) return null;
  if (input.pending && !input.entitled) return null;
  const due = paywallRequired({
    enabled: input.enabled,
    authed: input.authed,
    onboarded: input.onboarded,
    consentDue: input.consentDue,
    entitled: input.entitled,
  });
  if (due) return routeAllowedWithoutSubscription(input.pathname) ? null : '/paywall';
  if (input.pathname === '/paywall' && !input.changePlan) return '/home';
  return null;
}

/** The main shell hides the app only when the gate has decided there is no entitlement. */
export function subscriptionShellLocked(input: { enabled: boolean; loading: boolean; entitled: boolean }): boolean {
  return input.enabled && !input.loading && !input.entitled;
}

/** What the lookup effect should do. A failure is retried. An in-flight lookup is left alone. */
export function entitlementRefreshPlan(input: { sameUser: boolean; loading: boolean; failed: boolean }): 'skip' | 'load' | 'retry' {
  if (input.sameUser && input.loading) return 'skip';
  if (input.sameUser && !input.failed) return 'skip';
  return input.sameUser ? 'retry' : 'load';
}

/** True while this signed-in person's lookup has not settled. A different user's cache does not count. */
export function lookupPending(userId: string | null, cacheUserId: string | null, loading: boolean): boolean {
  return Boolean(userId) && (cacheUserId !== userId || loading);
}

/** True when this person's lookup failed and there was no earlier row to keep. */
export function lookupFailed(userId: string | null, cacheUserId: string | null, failed: boolean): boolean {
  return Boolean(userId) && cacheUserId === userId && failed;
}
