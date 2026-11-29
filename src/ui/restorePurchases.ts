import { entitlementActive, isSubscriptionProduct, storeKitJwsFromPurchase, type SubscriptionRecord } from '@/domain/subscription';
import { rememberEntitlement } from '@/ui/useEntitlement';

export type RestoreResult = 'restored' | 'empty' | 'inactive';

/**
 * Restore Purchases, shared by the plans screen and the Subscription screen.
 * Asks StoreKit for the Apple ID's active subscription, verifies it on the server,
 * and caches the result for this person. Throws when the store or server fails.
 */
export async function restoreSubscription(
  verify: (jws: string) => Promise<SubscriptionRecord | null>,
  userId: string | null | undefined,
): Promise<RestoreResult> {
  const iap = await import('expo-iap');
  await iap.initConnection();
  await iap.restorePurchases();
  const purchases = await iap.getAvailablePurchases({ onlyIncludeActiveItemsIOS: true });
  const match = purchases.find((purchase) => isSubscriptionProduct(purchase.productId));
  const picked = match ? storeKitJwsFromPurchase(match) : { kind: 'ignore' as const };
  if (picked.kind !== 'jws') return 'empty';
  const saved = await verify(picked.jws);
  if (userId) rememberEntitlement(userId, saved);
  return entitlementActive(saved) ? 'restored' : 'inactive';
}
