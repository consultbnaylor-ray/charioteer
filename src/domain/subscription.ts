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

/**
 * The saving of a yearly plan against 12 monthly payments, written the way the store writes
 * its own prices. The number is put into the monthly price string from StoreKit, so the symbol,
 * its position and the decimal mark always match the storefront: "$7.89" on a US storefront,
 * "£7.89" on a UK one. No currency is assumed here.
 */
export function storeSavingLine(input: {
  yearlyAmount: number | null;
  monthlyAmount: number | null;
  monthlyDisplayPrice: string | null;
  currency: string | null;
}): string | null {
  const { yearlyAmount: yearly, monthlyAmount: monthly } = input;
  if (yearly == null || monthly == null || !Number.isFinite(yearly) || !Number.isFinite(monthly)) return null;
  if (yearly <= 0 || monthly <= 0) return null;
  const saved = Math.round((monthly * 12 - yearly) * 100) / 100;
  if (!(saved > 0.004)) return null;
  const formatted = formatLikeStorePrice(saved, input.monthlyDisplayPrice) ?? narrowCurrency(saved, input.currency);
  return formatted ? `Save ${formatted} compared with paying monthly for 12 months` : null;
}

/** Puts an amount into a StoreKit price string in place of its number. Null when the string has no clear number. */
export function formatLikeStorePrice(amount: number, displayPrice: string | null | undefined): string | null {
  const price = displayPrice?.trim();
  if (!price || !Number.isFinite(amount)) return null;
  const match = /\d(?:[\d\s\u00a0\u202f.,']*\d)?/.exec(price);
  if (!match) return null;
  const digits = match[0];
  const decimal = /[.,](\d{2})$/.exec(digits);
  const mark = decimal ? digits[decimal.index] : null;
  const whole = Math.floor(amount);
  const pence = Math.round((amount - whole) * 100);
  const number = mark ? `${whole}${mark}${String(pence).padStart(2, '0')}` : String(Math.round(amount));
  return price.slice(0, match.index) + number + price.slice(match.index + digits.length);
}

/** Fallback when the store string has no usable number: the store's own currency code, written with its narrow symbol. */
function narrowCurrency(amount: number, currency: string | null): string | null {
  const code = currency?.trim().toUpperCase() ?? '';
  if (!/^[A-Z]{3}$/.test(code)) return null;
  try {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).format(amount);
  } catch {
    return null;
  }
}

/**
 * Apple's auto-renew disclosure for the plan that is selected right now, named so it cannot be
 * read as belonging to another card. The price string comes from StoreKit.
 */
export function selectedPlanDisclosure(input: {
  planName: string;
  displayPrice: string;
  periodUnit: string | null | undefined;
  freeTrial: boolean;
}): string {
  const price = input.displayPrice.trim();
  const period = periodPhraseFor(input.periodUnit);
  const lead = input.freeTrial
    ? `${input.planName}: free for 1 week, then ${price} ${period}.`
    : `${input.planName}: ${price} ${period}.`;
  return `${lead} Payment is taken by Apple. It renews automatically unless you cancel at least 24 hours before the end of the period. Manage or cancel in Settings > Apple ID > Subscriptions.`;
}

function periodPhraseFor(periodUnit: string | null | undefined): string {
  const unit = periodUnit?.trim().toLowerCase();
  if (unit === 'year') return 'per year';
  if (unit === 'month') return 'per month';
  if (unit === 'week') return 'per week';
  return 'per period';
}

/** The plan card line with its price, such as "£39.99 a month". The price string comes from StoreKit. */
export function planPriceLine(displayPrice: string, periodUnit: string | null | undefined): string {
  const unit = periodUnit?.trim().toLowerCase();
  const period = unit === 'year' ? 'a year' : unit === 'month' ? 'a month' : unit === 'week' ? 'a week' : '';
  const price = displayPrice.trim();
  return period ? `${price} ${period}` : price;
}

/** One line under each tier heading on the plans screen. */
export const TIER_SUMMARY: Record<'standard' | 'pro' | 'max', string> = {
  standard: 'Everything in Charioteer, with everyday limits on the AI coach.',
  pro: 'More coach messages, meal estimates and health plans.',
  max: 'Our highest limits, for heavy daily use.',
};

/** What each tier allows, from the same limits the server enforces. */
export function tierAllowanceLines(limits: { coach: { day: number }; meal: { day: number }; plan: { month: number } }): string[] {
  return [
    `${limits.coach.day} coach messages a day`,
    `${limits.meal.day} meal photo estimates a day`,
    `${limits.plan.month} health plans a month`,
  ];
}

/** On the plans screen while the App Store has not returned prices. No price is guessed. */
export const PRICES_LOADING_NOTE = 'Prices show here once the App Store sends them, in your own currency.';
