import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { useRepository, useSnapshot } from '@/data';
import { shownError } from '@/domain/errors';
import { paywallChangeRequested, paywallShowsNotNow } from '@/domain/paywallGate';
import { PRIVACY_POLICY_URL } from '@/domain/privacyPolicy';
import {
  MONTHLY_DISPLAY_NAME,
  MONTHLY_PRODUCT_ID,
  PRO_DISPLAY_NAME,
  PRO_PRODUCT_ID,
  SUBSCRIPTION_BENEFITS,
  SUBSCRIPTION_PRODUCT_IDS,
  TERMS_URL,
  UNLIMITED_DISPLAY_NAME,
  UNLIMITED_PRODUCT_ID,
  YEARLY_DISPLAY_NAME,
  YEARLY_PRODUCT_ID,
  defaultPlanId,
  entitlementActive,
  isSubscriptionProduct,
  orderedPlanIds,
  paywallEnabled,
  paywallOpeningNote,
  periodPhrase,
  planPriceLine,
  PRICES_LOADING_NOTE,
  purchaseOutcome,
  selectedPlanDisclosure,
  storeKitJwsFromPurchase,
  storeSavingLine,
  TIER_SUMMARY,
  tierAllowanceLines,
  trialButtonLabel,
} from '@/domain/subscription';
import { TIER_LIMITS } from '@/domain/tierLimits';
import { ChartSectionHeading } from '@/ui/ChartSectionHeading';
import { restoreSubscription } from '@/ui/restorePurchases';
import { rememberEntitlement, useEntitlement } from '@/ui/useEntitlement';
import { useAppTheme } from '@/ui/theme';
import { Button, Card, ErrorNote, Field, Screen, T } from '@/ui/ui';

type StorePlan = {
  id: string;
  displayPrice: string;
  amount: number | null;
  currency: string | null;
  periodUnit: string | null;
  paymentMode: string | null;
};

type Phase = 'loading' | 'ready' | 'unavailable' | 'purchasing' | 'restoring';

const CANCELLED = 'Purchase cancelled.';
const PENDING = 'The purchase is waiting for approval. You can use Restore Purchases after it is approved.';
const FAILED = 'The purchase did not finish. Try again, or use Restore Purchases if you already subscribed.';
const UNAVAILABLE = 'The subscription is not available from the App Store right now.';
const RESTORE_EMPTY = 'No subscription was found for this Apple ID.';
const ALREADY_OWNED = 'This Apple ID already has the subscription. Use Restore Purchases.';
const NOT_ACTIVE = 'This subscription is not active.';
/** Under every monthly plan. Not on the yearly plan. */
const CANCEL_ANYTIME = 'Cancel anytime';
/** Standard monthly, Pro and Max are billed monthly. The yearly Standard plan is not. */
const MONTHLY_PLAN_IDS: ReadonlySet<string> = new Set([MONTHLY_PRODUCT_ID, PRO_PRODUCT_ID, UNLIMITED_PRODUCT_ID]);
const SLOW = 'The plans are taking a while to load. Check your connection and try again.';
/** How long the plans may load before the screen says so and offers Try again. */
const LOAD_TIMEOUT_MS = 12_000;

function readPlan(value: unknown): StorePlan | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as {
    id?: unknown;
    displayPrice?: unknown;
    price?: unknown;
    currency?: unknown;
    subscriptionPeriodUnitIOS?: unknown;
    introductoryPricePaymentModeIOS?: unknown;
  };
  if (typeof row.id !== 'string' || !isSubscriptionProduct(row.id)) return null;
  if (typeof row.displayPrice !== 'string' || !row.displayPrice.trim()) return null;
  const amount = typeof row.price === 'number' && Number.isFinite(row.price) ? row.price : null;
  return {
    id: row.id,
    displayPrice: row.displayPrice.trim(),
    amount,
    currency: typeof row.currency === 'string' ? row.currency : null,
    periodUnit: typeof row.subscriptionPeriodUnitIOS === 'string' ? row.subscriptionPeriodUnitIOS : null,
    paymentMode: typeof row.introductoryPricePaymentModeIOS === 'string' ? row.introductoryPricePaymentModeIOS : null,
  };
}

function planName(id: string): string {
  if (id === YEARLY_PRODUCT_ID) return YEARLY_DISPLAY_NAME;
  if (id === MONTHLY_PRODUCT_ID) return MONTHLY_DISPLAY_NAME;
  if (id === PRO_PRODUCT_ID) return PRO_DISPLAY_NAME;
  if (id === UNLIMITED_PRODUCT_ID) return UNLIMITED_DISPLAY_NAME;
  return 'Subscription';
}

/** One plan inside a tier card. The selected one has the accent edge, a filled marker and the word Selected. */
function PlanOption({
  name,
  amount,
  period,
  monthly,
  price,
  trial,
  badge,
  extra,
  chosen,
  onPress,
}: {
  name: string;
  /** The store price on its own, as the store sends it. The biggest text in the option. */
  amount: string;
  /** Billing period, such as per month. */
  period: string;
  /** Billed monthly, so the option says Cancel anytime. */
  monthly: boolean;
  /** Price and period in one line, for the screen reader. */
  price: string;
  trial: boolean;
  badge: string | null;
  extra: string | null;
  chosen: boolean;
  onPress: () => void;
}) {
  const theme = useAppTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: chosen, checked: chosen }}
      accessibilityLabel={`${name}, ${price}${monthly ? `, ${CANCEL_ANYTIME}` : ''}${trial ? ', 1-week free trial' : ''}${chosen ? ', selected' : ''}`}
      onPress={onPress}
      style={({ pressed }) => ({
        alignSelf: 'stretch',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        minHeight: 64,
        paddingVertical: 14,
        paddingHorizontal: 16,
        borderRadius: 12,
        borderWidth: chosen ? 2.5 : 1,
        borderColor: chosen ? theme.colors.accent : theme.colors.line,
        backgroundColor: theme.colors.surface,
        opacity: pressed ? 0.86 : 1,
      })}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          borderWidth: 2,
          borderColor: chosen ? theme.colors.accent : theme.colors.muted,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {chosen ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.colors.accent }} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {badge ? <T variant="label">{badge}</T> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 6 }}>
          <T style={{ fontFamily: theme.font.bodyStrong, fontSize: 26 * theme.scale }}>{amount}</T>
          {period ? <T style={{ fontFamily: theme.font.bodyStrong }}>{period}</T> : null}
        </View>
        <T variant="muted">{name}</T>
        {monthly ? <T variant="muted">{CANCEL_ANYTIME}</T> : null}
        {trial ? <T>{`1-week free trial, then ${price}`}</T> : null}
        {extra ? <T variant="muted">{extra}</T> : null}
      </View>
      {chosen ? <T variant="label">Selected</T> : null}
    </Pressable>
  );
}

export default function PaywallScreen() {
  const repo = useRepository();
  const snap = useSnapshot();
  const router = useRouter();
  const theme = useAppTheme();
  const params = useLocalSearchParams<{ change?: string | string[] }>();
  const entitlement = useEntitlement();
  const [attempt, setAttempt] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [phase, setPhase] = useState<Phase>(Platform.OS === 'ios' && paywallEnabled() ? 'loading' : 'unavailable');
  const [plans, setPlans] = useState<StorePlan[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(YEARLY_PRODUCT_ID);
  const [note, setNote] = useState<string | null>(paywallOpeningNote(Platform.OS, paywallEnabled()));
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    if (!paywallEnabled() || Platform.OS !== 'ios') return;
    let removeUpdate = () => {};
    let removeError = () => {};
    let stopped = false;
    // A store that never answers must not leave the screen on Loading with every button off.
    const slow = setTimeout(() => {
      if (stopped) return;
      setPhase((current) => {
        if (current !== 'loading') return current;
        setNote(SLOW);
        return 'unavailable';
      });
    }, LOAD_TIMEOUT_MS);

    const accept = async (purchase: { productId?: string | null; purchaseToken?: string | null; purchaseState?: string | null }) => {
      const picked = storeKitJwsFromPurchase(purchase);
      if (picked.kind === 'ignore') return;
      if (picked.kind === 'pending') {
        setPhase('ready');
        setNote(PENDING);
        return;
      }
      try {
        const row = await repo.verifyOwnSubscription(picked.jws);
        const iap = await import('expo-iap');
        await iap.finishTransaction({ purchase: purchase as never, isConsumable: false });
        if (!entitlementActive(row)) {
          setPhase('ready');
          setNote(NOT_ACTIVE);
          return;
        }
        if (snap.session?.userId) rememberEntitlement(snap.session.userId, row);
        router.replace('/home');
      } catch (err) {
        setPhase('ready');
        setError(shownError(err, FAILED));
      }
    };

    void (async () => {
      try {
        const iap = await import('expo-iap');
        if (stopped) return;
        await iap.initConnection();
        const updated = iap.purchaseUpdatedListener((purchase) => {
          void accept(purchase);
        });
        const failed = iap.purchaseErrorListener((purchaseError) => {
          const outcome = purchaseOutcome(purchaseError.code);
          setPhase('ready');
          setNote(outcome === 'cancelled' ? CANCELLED : outcome === 'pending' ? PENDING : outcome === 'restore' ? ALREADY_OWNED : FAILED);
        });
        removeUpdate = () => updated.remove();
        removeError = () => failed.remove();
        const listed = await iap.fetchProducts({ skus: [...SUBSCRIPTION_PRODUCT_IDS], type: 'subs' });
        if (stopped) return;
        const byId = new Map<string, StorePlan>();
        for (const item of listed ?? []) {
          const plan = readPlan(item);
          if (plan) byId.set(plan.id, plan);
        }
        const loaded = orderedPlanIds([...byId.keys()]).map((id) => byId.get(id)).filter((plan): plan is StorePlan => plan != null);
        setPlans(loaded);
        setSelectedId(defaultPlanId(loaded.map((plan) => plan.id)));
        setPhase(loaded.length ? 'ready' : 'unavailable');
        if (!loaded.length) setNote(UNAVAILABLE);
      } catch {
        if (!stopped) {
          setPhase('unavailable');
          setNote(UNAVAILABLE);
        }
      }
    })();

    return () => {
      stopped = true;
      clearTimeout(slow);
      removeUpdate();
      removeError();
    };
  }, [repo, router, snap.session?.userId, attempt]);

  const selected = plans.find((plan) => plan.id === selectedId) ?? null;
  const yearly = plans.find((plan) => plan.id === YEARLY_PRODUCT_ID) ?? null;
  const monthly = plans.find((plan) => plan.id === MONTHLY_PRODUCT_ID) ?? null;
  const saving = yearly && monthly
    ? storeSavingLine({
      yearlyAmount: yearly.amount,
      monthlyAmount: monthly.amount,
      monthlyDisplayPrice: monthly.displayPrice,
      currency: monthly.currency ?? yearly.currency,
    })
    : null;

  async function startTrial() {
    if (!selected || busy.current || Platform.OS !== 'ios') return;
    busy.current = true;
    setPhase('purchasing');
    setNote(null);
    setError(null);
    try {
      const iap = await import('expo-iap');
      await iap.requestPurchase({
        request: { apple: { sku: selected.id } },
        type: 'subs',
      });
    } catch (err) {
      const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : null;
      const outcome = purchaseOutcome(code);
      setPhase('ready');
      setNote(outcome === 'cancelled' ? CANCELLED : outcome === 'pending' ? PENDING : FAILED);
    } finally {
      busy.current = false;
    }
  }

  async function restore() {
    if (busy.current || Platform.OS !== 'ios') return;
    busy.current = true;
    setPhase('restoring');
    setNote(null);
    setError(null);
    try {
      const result = await restoreSubscription((jws) => repo.verifyOwnSubscription(jws), snap.session?.userId);
      if (result === 'empty') {
        setPhase(plans.length ? 'ready' : 'unavailable');
        setNote(RESTORE_EMPTY);
        return;
      }
      if (result === 'inactive') {
        setPhase('ready');
        setNote(NOT_ACTIVE);
        return;
      }
      router.replace('/home');
    } catch (err) {
      setPhase(plans.length ? 'ready' : 'unavailable');
      setError(shownError(err, FAILED));
    } finally {
      busy.current = false;
    }
  }

  const freeTrial = selected?.paymentMode === 'free-trial';
  const selectedName = selected ? planName(selected.id) : null;
  // The close control is only for a subscriber, or for someone who opened this screen from Profile.
  // A new person with no plan has no way past the plans except subscribing, restoring, or signing out.
  const canLeave = paywallShowsNotNow({
    entitled: entitlement.entitled,
    intentional: paywallChangeRequested(params.change),
  });
  const leaving = useRef(false);

  function leavePaywall() {
    if (leaving.current) return;
    leaving.current = true;
    if (router.canGoBack()) router.back();
    else router.replace('/home');
  }

  function retryPlans() {
    if (busy.current) return;
    setPlans([]);
    setError(null);
    setNote(null);
    setPhase('loading');
    setAttempt((value) => value + 1);
  }

  function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setError(null);
    void repo.signOut()
      .catch((err: unknown) => setError(shownError(err, 'Could not sign out.')))
      .finally(() => setSigningOut(false));
  }

  return (
    <Screen
      banner={canLeave ? (
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={12}
            onPress={leavePaywall}
            style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <T style={{ fontFamily: theme.font.bodyStrong, fontSize: 26 * theme.scale }}>✕</T>
          </Pressable>
        </View>
      ) : undefined}
      eyebrow="Subscription" title="IronFire" intro="IronFire is a subscription app. Pick a plan to start. Every plan has the full app; they differ in how much the AI coach can do each day.">
      <Card>
        <ChartSectionHeading>What you get</ChartSectionHeading>
        {SUBSCRIPTION_BENEFITS.map((benefit) => <T key={benefit}>{benefit}</T>)}
        {phase === 'loading' ? <T variant="muted">Loading the subscription.</T> : null}
        {phase !== 'loading' && !plans.length ? <T variant="muted">{PRICES_LOADING_NOTE}</T> : null}
      </Card>
      {([
        ['Standard', 'standard', [YEARLY_PRODUCT_ID, MONTHLY_PRODUCT_ID]],
        ['Pro', 'pro', [PRO_PRODUCT_ID]],
        ['Max', 'max', [UNLIMITED_PRODUCT_ID]],
      ] as const).map(([title, tier, ids]) => {
        const section = ids.map((id) => plans.find((plan) => plan.id === id)).filter((plan): plan is StorePlan => plan != null);
        if (!section.length && plans.length) return null;
        return (
          <Card key={tier}>
            <ChartSectionHeading>{title}</ChartSectionHeading>
            <T variant="muted">{TIER_SUMMARY[tier]}</T>
            <View style={{ gap: 4, alignSelf: 'stretch' }}>
              {tierAllowanceLines(TIER_LIMITS[tier]).map((line) => <T key={line}>{line}</T>)}
            </View>
            {section.map((plan) => (
              <PlanOption
                key={plan.id}
                name={planName(plan.id)}
                amount={plan.displayPrice}
                period={periodPhrase(plan.periodUnit, 'per')}
                monthly={MONTHLY_PLAN_IDS.has(plan.id)}
                price={planPriceLine(plan.displayPrice, plan.periodUnit)}
                trial={plan.paymentMode === 'free-trial'}
                badge={plan.id === YEARLY_PRODUCT_ID ? 'Best value' : null}
                extra={plan.id === YEARLY_PRODUCT_ID ? saving : null}
                chosen={plan.id === selected?.id}
                onPress={() => setSelectedId(plan.id)}
              />
            ))}
          </Card>
        );
      })}
      <Card>
        <ChartSectionHeading>Your plan</ChartSectionHeading>
        {selected && selectedName ? (
          <>
            <T style={{ fontFamily: theme.font.bodyStrong }}>{selectedName}</T>
            <T>{planPriceLine(selected.displayPrice, selected.periodUnit)}</T>
            <T variant="muted">
              {selectedPlanDisclosure({ planName: selectedName, displayPrice: selected.displayPrice, periodUnit: selected.periodUnit, freeTrial })}
            </T>
          </>
        ) : null}
        {note ? <T variant="muted">{note}</T> : null}
        <Button
          label={trialButtonLabel(selected?.paymentMode)}
          pending={phase === 'purchasing'}
          pendingLabel="Starting the subscription"
          disabled={!selected || phase === 'loading' || phase === 'unavailable' || phase === 'purchasing' || phase === 'restoring'}
          onPress={() => void startTrial()}
        />
        <Button
          label="Restore Purchases"
          tone="quiet"
          pending={phase === 'restoring'}
          pendingLabel="Restoring purchases"
          disabled={Platform.OS !== 'ios' || phase === 'purchasing' || phase === 'restoring'}
          onPress={() => void restore()}
        />
        {phase === 'unavailable' && Platform.OS === 'ios' && paywallEnabled() ? (
          <Button label="Try again" onPress={retryPlans} />
        ) : null}
        <Button
          label="Sign out"
          tone="quiet"
          pending={signingOut}
          pendingLabel="Signing out"
          disabled={signingOut}
          onPress={signOut}
        />
        <View style={{ gap: 8, alignSelf: 'stretch' }}>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(TERMS_URL)}>
            <T style={{ textDecorationLine: 'underline' }}>Terms of Use</T>
          </Pressable>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)}>
            <T style={{ textDecorationLine: 'underline' }}>Privacy Policy</T>
          </Pressable>
          <Pressable accessibilityRole="link" onPress={() => router.push('/help' as never)}>
            <T style={{ textDecorationLine: 'underline' }}>Help and crisis lines</T>
          </Pressable>
        </View>
      </Card>
      <Card>
        <ChartSectionHeading>Account</ChartSectionHeading>
      <Field label="Type DELETE to remove the account" value={confirm} onChangeText={setConfirm} />
      <Button
        label="Delete account and data"
        tone="sos"
        disabled={confirm !== 'DELETE' || deleting}
        disabledReason={confirm === 'DELETE' ? undefined : 'Type DELETE to remove the account.'}
        pending={deleting}
        onPress={() => {
          setDeleting(true);
          void repo.deleteAccount()
            .catch((err: unknown) => setError(shownError(err, 'Could not delete the account.')))
            .finally(() => setDeleting(false));
        }}
      />
      </Card>
      <ErrorNote>{error}</ErrorNote>
    </Screen>
  );
}
