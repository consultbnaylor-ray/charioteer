import {
  entitlementActive,
  isPaywallFlagOn,
  subscriptionStatusLabel,
  type SubscriptionRecord,
} from '../../supabase/functions/_shared/subscriptionRules.ts';

export {
  APPLE_APP_ID,
  BUNDLE_ID,
  MONTHLY_DISPLAY_NAME,
  MONTHLY_PRODUCT_ID,
  PRO_DISPLAY_NAME,
  PRO_PRODUCT_ID,
  SUBSCRIPTION_BENEFITS,
  SUBSCRIPTION_GROUP_ID,
  SUBSCRIPTION_GROUP_NAME,
  SUBSCRIPTION_PRODUCT_IDS,
  SUBSCRIPTION_REFERENCE_NAME,
  TERMS_URL,
  UNLIMITED_DISPLAY_NAME,
  UNLIMITED_PRODUCT_ID,
  YEARLY_DISPLAY_NAME,
  YEARLY_PRODUCT_ID,
  YEARLY_REFERENCE_NAME,
  applyServerNotification,
  defaultPlanId,
  entitlementActive,
  isPaywallFlagOn,
  isSubscriptionProduct,
  orderedPlanIds,
  paywallRequired,
  periodPhrase,
  planOfferLine,
  planTitle,
  priceLine,
  purchaseOutcome,
  readNotificationClaims,
  readTransactionClaims,
  renewalDisclosure,
  routeAllowedWithoutSubscription,
  storeKitJwsFromPurchase,
  subscriptionRecordFromDb,
  subscriptionStatusLabel,
  trialButtonLabel,
  yearlySavingLabel,
} from '../../supabase/functions/_shared/subscriptionRules.ts';

export type {
  SubscriptionRecord,
  SubscriptionStatus,
  VerifiedSubscription,
} from '../../supabase/functions/_shared/subscriptionRules.ts';

/** Build flag. Unset or anything other than the string true leaves the app as it is today. */
/** On the plans screen when this build has the App Store purchase switched off, such as TestFlight. */
export const PAYWALL_OFF_NOTE = "Upgrades can't be bought in this test build yet. They open when Charioteer is on the App Store. Your current plan and credits still work.";

/** The plans screen note before the store loads: iOS only, or the purchase switched off in this build. */
export function paywallOpeningNote(os: string, enabled: boolean): string | null {
  if (os !== 'ios') return 'Subscriptions are available in the iOS app.';
  return enabled ? null : PAYWALL_OFF_NOTE;
}

export function paywallEnabled(env?: { EXPO_PUBLIC_PAYWALL_ENABLED?: string }): boolean {
  const value = env === undefined ? process.env.EXPO_PUBLIC_PAYWALL_ENABLED : env.EXPO_PUBLIC_PAYWALL_ENABLED;
  return isPaywallFlagOn(value);
}

const TIER_NAMES = { standard: 'Standard', pro: 'Pro', max: 'Max' } as const;

export type PlanSummary = {
  /** The plan in a few words, such as "Pro · Free tester access". */
  title: string;
  /** One line under the title. */
  detail: string;
  /** True when the person already has a plan, so the plans button reads as an upgrade. */
  hasPlan: boolean;
};

/**
 * What the Subscription screen says about the current plan. A comp granted in the
 * database wins over the App Store row, the same order the allowance uses.
 */
export function subscriptionPlanSummary(input: {
  comp: { tier: 'standard' | 'pro' | 'max'; expiresAt: string | null } | null;
  row: SubscriptionRecord | null;
  now?: number;
}): PlanSummary {
  const now = input.now ?? Date.now();
  if (input.comp) {
    const tier = TIER_NAMES[input.comp.tier];
    const until = input.comp.expiresAt ? Date.parse(input.comp.expiresAt) : NaN;
    const detail = Number.isFinite(until)
      ? `Free tester access until ${new Date(until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' })}. No payment is taken.`
      : 'Free tester access with no end date. No payment is taken.';
    return { title: `${tier} · Free tester access`, detail, hasPlan: true };
  }
  if (input.row && entitlementActive(input.row, now)) {
    const trial = input.row.isTrial;
    return {
      title: subscriptionStatusLabel(input.row, now),
      detail: trial
        ? 'Your free trial is running. Pick a plan below to keep going or move up a tier.'
        : 'Billed by Apple. Change tier below, or manage renewal in your Apple ID.',
      hasPlan: true,
    };
  }
  return {
    title: input.row ? subscriptionStatusLabel(input.row, now) : 'No plan yet',
    detail: 'See the Standard, Pro and Max plans and their prices.',
    hasPlan: false,
  };
}

/** The button that opens the plans screen. It shows in every state. */
export function plansButtonLabel(hasPlan: boolean): string {
  return hasPlan ? 'Upgrade or change plan' : 'See plans and prices';
}
