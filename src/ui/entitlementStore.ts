import { overrideActive, type EntitlementOverride } from '@/domain/entitlementOverride';
import { ENTITLEMENT_RETRY_MS } from '@/domain/paywallGate';
import { FETCH_TIMEOUT_MS } from '@/domain/retryFetch';
import type { SubscriptionRecord } from '@/domain/subscription';

type Cache = {
  userId: string | null;
  loading: boolean;
  failed: boolean;
  row: SubscriptionRecord | null;
};

type OverrideCache = {
  userId: string | null;
  loading: boolean;
  failed: boolean;
  row: EntitlementOverride | null;
};

let cache: Cache = { userId: null, loading: false, failed: false, row: null };
let planToken = 0;
let planRetry: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

let overrideCache: OverrideCache = { userId: null, loading: false, failed: false, row: null };
let overrideToken = 0;
let overrideRetry: ReturnType<typeof setTimeout> | null = null;
const overrideListeners = new Set<() => void>();

function withLookupTimeout<T>(work: Promise<T>, ms = FETCH_TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The request timed out.')), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function emit() {
  for (const listener of listeners) listener();
}

function emitOverride() {
  for (const listener of overrideListeners) listener();
}

export function subscribeEntitlement(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function entitlementSnapshot(): Cache {
  return cache;
}

function cancelPlanRetry() {
  if (planRetry) clearTimeout(planRetry);
  planRetry = null;
}

function cancelOverrideRetry() {
  if (overrideRetry) clearTimeout(overrideRetry);
  overrideRetry = null;
}

export function clearEntitlement() {
  planToken += 1;
  cancelPlanRetry();
  cache = { userId: null, loading: false, failed: false, row: null };
  emit();
}

export function rememberEntitlement(userId: string, row: SubscriptionRecord | null) {
  planToken += 1;
  cancelPlanRetry();
  cache = { userId, loading: false, failed: false, row };
  emit();
}

/**
 * A thrown lookup stays failed with the previous row, or with nothing.
 * It does not become a settled empty subscription. A newer lookup wins over a late failure.
 */
export async function refreshEntitlement(userId: string, load: () => Promise<SubscriptionRecord | null>) {
  const token = ++planToken;
  cancelPlanRetry();
  const kept = cache.userId === userId ? cache.row : null;
  cache = { userId, loading: true, failed: false, row: kept };
  emit();
  try {
    const row = await withLookupTimeout(load());
    if (token !== planToken) return;
    cache = { userId, loading: false, failed: false, row };
  } catch {
    if (token !== planToken) return;
    cache = { userId, loading: false, failed: kept == null, row: kept };
    if (kept == null) {
      planRetry = setTimeout(() => {
        planRetry = null;
        if (cache.userId !== userId || !cache.failed) return;
        void refreshEntitlement(userId, load);
      }, ENTITLEMENT_RETRY_MS);
    }
  }
  emit();
}

export function subscribeEntitlementOverride(listener: () => void) {
  overrideListeners.add(listener);
  return () => {
    overrideListeners.delete(listener);
  };
}

export function entitlementOverrideSnapshot(): OverrideCache {
  return overrideCache;
}

export function clearEntitlementOverride() {
  overrideToken += 1;
  cancelOverrideRetry();
  overrideCache = { userId: null, loading: false, failed: false, row: null };
  emitOverride();
}

/** The row the gate can use. An expired comp is not access. */
export function activeEntitlementOverride(row: EntitlementOverride | null): EntitlementOverride | null {
  return overrideActive(row) ? row : null;
}

export async function refreshEntitlementOverride(userId: string, load: () => Promise<EntitlementOverride | null>) {
  const token = ++overrideToken;
  cancelOverrideRetry();
  const kept = overrideCache.userId === userId ? overrideCache.row : null;
  overrideCache = { userId, loading: true, failed: false, row: kept };
  emitOverride();
  try {
    const row = await withLookupTimeout(load());
    if (token !== overrideToken) return;
    overrideCache = { userId, loading: false, failed: false, row };
  } catch {
    if (token !== overrideToken) return;
    overrideCache = { userId, loading: false, failed: kept == null, row: kept };
    if (kept == null) {
      overrideRetry = setTimeout(() => {
        overrideRetry = null;
        if (overrideCache.userId !== userId || !overrideCache.failed) return;
        void refreshEntitlementOverride(userId, load);
      }, ENTITLEMENT_RETRY_MS);
    }
  }
  emitOverride();
}
