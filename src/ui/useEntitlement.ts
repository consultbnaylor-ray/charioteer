import { useEffect, useSyncExternalStore } from 'react';

import { useRepository, useSnapshot } from '@/data';
import {
  entitlementGatePending,
  entitlementRefreshPlan,
  lookupFailed,
  lookupPending,
} from '@/domain/paywallGate';
import { entitlementActive, paywallEnabled } from '@/domain/subscription';
import {
  activeEntitlementOverride,
  clearEntitlement,
  clearEntitlementOverride,
  entitlementOverrideSnapshot,
  entitlementSnapshot,
  refreshEntitlement,
  refreshEntitlementOverride,
  rememberEntitlement,
  subscribeEntitlement,
  subscribeEntitlementOverride,
} from '@/ui/entitlementStore';

export { clearEntitlement, entitlementSnapshot, refreshEntitlement, rememberEntitlement, subscribeEntitlement };

/** The signed-in person's comp, including while the paywall flag is off. */
export function useEntitlementOverride() {
  const repo = useRepository();
  const snap = useSnapshot();
  const current = useSyncExternalStore(subscribeEntitlementOverride, entitlementOverrideSnapshot, entitlementOverrideSnapshot);
  const userId = snap.session?.userId ?? null;

  useEffect(() => {
    if (!snap.ready) return;
    if (!userId) {
      if (entitlementOverrideSnapshot().userId !== null) clearEntitlementOverride();
      return;
    }
    const state = entitlementOverrideSnapshot();
    const action = entitlementRefreshPlan({
      sameUser: state.userId === userId,
      loading: state.loading,
      failed: state.failed,
    });
    // A failed lookup retries from the store. Starting another one here would stack.
    if (action !== 'load') return;
    void refreshEntitlementOverride(userId, () => repo.loadEntitlementOverride());
  }, [repo, snap.ready, userId, current.userId, current.loading, current.failed]);

  const row = current.userId === userId ? current.row : null;
  return {
    row: activeEntitlementOverride(row),
    loading: lookupPending(userId, current.userId, current.loading),
    failed: lookupFailed(userId, current.userId, current.failed),
  };
}

export function useEntitlement() {
  const repo = useRepository();
  const snap = useSnapshot();
  const enabled = paywallEnabled();
  const comp = useEntitlementOverride();
  const current = useSyncExternalStore(subscribeEntitlement, entitlementSnapshot, entitlementSnapshot);
  const userId = snap.session?.userId ?? null;

  // The subscription row is read even while the paywall flag is off, so the AI credits line shows the real plan.
  useEffect(() => {
    if (!snap.ready) return;
    if (!userId) {
      if (entitlementSnapshot().userId !== null) clearEntitlement();
      return;
    }
    const state = entitlementSnapshot();
    const action = entitlementRefreshPlan({
      sameUser: state.userId === userId,
      loading: state.loading,
      failed: state.failed,
    });
    // A failed lookup retries from the store. Starting another one here would stack.
    if (action !== 'load') return;
    void refreshEntitlement(userId, () => repo.loadOwnSubscription());
  }, [repo, snap.ready, userId, current.userId, current.loading, current.failed]);

  const planRow = current.userId === userId ? current.row : null;
  const planLoading = lookupPending(userId, current.userId, current.loading);
  const planFailed = lookupFailed(userId, current.userId, current.failed);
  const row = enabled ? planRow : null;
  // Stays true while either lookup is in flight or has failed, until one of them grants access.
  // A failure is unknown, so the gate retries it and never treats it as "not entitled".
  const loading = entitlementGatePending({
    enabled,
    planLoading,
    planFailed,
    compLoading: comp.loading,
    compFailed: comp.failed,
    entitled: enabled ? (entitlementActive(row) || comp.row != null) : false,
  });
  return {
    enabled,
    loading,
    failed: enabled && planFailed,
    entitled: enabled ? (entitlementActive(row) || comp.row != null) : false,
    comp: comp.row,
    compLoading: comp.loading,
    compFailed: comp.failed,
    row,
    /** The store subscription whatever the paywall flag says. For the AI credits line only, not for gating. */
    planRow,
    planLoading,
    planFailed,
    refresh: () => {
      if (!userId) return Promise.resolve();
      const jobs = [
        refreshEntitlement(userId, () => repo.loadOwnSubscription()),
        refreshEntitlementOverride(userId, () => repo.loadEntitlementOverride()),
      ];
      return Promise.all(jobs).then(() => undefined);
    },
  };
}
