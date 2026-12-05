import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';

import { useRepository, useSnapshot } from '@/data';
import { shownError } from '@/domain/errors';
import { PAYWALL_CHANGE_HREF } from '@/domain/paywallGate';
import { paywallEnabled, plansButtonLabel, subscriptionPlanSummary } from '@/domain/subscription';
import { restoreSubscription } from '@/ui/restorePurchases';
import { useEntitlement } from '@/ui/useEntitlement';
import { Button, Card, ErrorNote, Screen, T } from '@/ui/ui';

const RESTORED = 'Your subscription is restored.';
const RESTORE_EMPTY = 'No subscription was found for this Apple ID.';
const NOT_ACTIVE = 'The subscription on this Apple ID is not active.';
const IOS_ONLY = 'Manage the subscription in Settings > Apple ID > Subscriptions on your iPhone.';

/** Its own menu section under Account. Shows the plan and opens the plans screen in every state. */
export default function SubscriptionScreen() {
  const repo = useRepository();
  const snap = useSnapshot();
  const router = useRouter();
  const entitlement = useEntitlement();
  const [managing, setManaging] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  if (!paywallEnabled()) {
    return (
      <Screen eyebrow="Account" title="Subscription" intro="Plans are not on in this build.">
        <Card>
          <T>Your current plan and credits still work.</T>
        </Card>
      </Screen>
    );
  }

  const checking = entitlement.loading || entitlement.compLoading;
  const summary = subscriptionPlanSummary({ comp: entitlement.comp, row: entitlement.row });
  const comp = entitlement.comp != null;

  function openPlans() {
    setOpening(true);
    router.push(PAYWALL_CHANGE_HREF as never);
    setTimeout(() => setOpening(false), 600);
  }

  async function manage() {
    setNote(null);
    setError(null);
    if (Platform.OS !== 'ios') {
      setNote(IOS_ONLY);
      return;
    }
    setManaging(true);
    try {
      const iap = await import('expo-iap');
      await iap.initConnection();
      try {
        await iap.showManageSubscriptionsIOS();
      } catch {
        await iap.deepLinkToSubscriptions({});
      }
    } catch {
      setError('Could not open subscription settings.');
    } finally {
      setManaging(false);
    }
  }

  async function restore() {
    if (restoring || Platform.OS !== 'ios') return;
    setNote(null);
    setError(null);
    setRestoring(true);
    try {
      const result = await restoreSubscription((jws) => repo.verifyOwnSubscription(jws), snap.session?.userId);
      setNote(result === 'restored' ? RESTORED : result === 'empty' ? RESTORE_EMPTY : NOT_ACTIVE);
    } catch (err) {
      setError(shownError(err, 'Could not restore purchases. Try again.'));
    } finally {
      setRestoring(false);
    }
  }

  return (
    <Screen eyebrow="Account" title="Subscription" intro="Your plan, upgrades and Apple billing in one place.">
      <Card>
        <T variant="label">Current plan</T>
        <T>{checking ? 'Checking your plan…' : summary.title}</T>
        {checking ? null : <T variant="muted">{summary.detail}</T>}
      </Card>
      <Card>
        <T variant="label">Plans</T>
        <T variant="muted">Standard, Pro and Max, with prices from the App Store.</T>
        <Button
          label={plansButtonLabel(summary.hasPlan)}
          pending={opening}
          pendingLabel="Opening plans"
          onPress={openPlans}
        />
      </Card>
      <Card>
        <T variant="label">Apple billing</T>
        <T variant="muted">
          {comp
            ? 'Free tester access is not billed by Apple. Use these only if you also subscribed on this Apple ID.'
            : 'Renewal and cancellation are handled in your Apple ID.'}
        </T>
        <Button
          label="Manage subscription in Apple ID"
          tone="quiet"
          pending={managing}
          pendingLabel="Opening Apple subscriptions"
          onPress={() => void manage()}
        />
        <Button
          label="Restore Purchases"
          tone="quiet"
          pending={restoring}
          pendingLabel="Restoring purchases"
          disabled={Platform.OS !== 'ios' || restoring}
          disabledReason={Platform.OS !== 'ios' ? 'Restore Purchases works in the iOS app.' : undefined}
          onPress={() => void restore()}
        />
        {note ? <T variant="muted">{note}</T> : null}
      </Card>
      <ErrorNote>{error}</ErrorNote>
    </Screen>
  );
}
