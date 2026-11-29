import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { APP_SECTIONS, menuSections } from '@/domain/sections';
import {
  MONTHLY_PRODUCT_ID,
  PRO_PRODUCT_ID,
  plansButtonLabel,
  routeAllowedWithoutSubscription,
  subscriptionPlanSummary,
  type SubscriptionRecord,
} from '@/domain/subscription';

const NOW = Date.parse('2026-11-29T12:00:00.000Z');
const LATER = '2026-12-29T12:00:00.000Z';

function row(patch: Partial<SubscriptionRecord> = {}): SubscriptionRecord {
  return { productId: MONTHLY_PRODUCT_ID, status: 'active', expiresAt: LATER, isTrial: false, environment: 'Production', ...patch };
}

describe('Subscription section', () => {
  it('sits in the Account menu directly below You, and hides while the paywall is off', () => {
    const account = menuSections(true).filter((section) => section.group === 'account').map((section) => section.id);
    expect(account).toEqual(['you', 'subscription', 'notifications', 'privacy']);
    expect(APP_SECTIONS.find((section) => section.id === 'subscription')).toMatchObject({ href: '/subscription', icon: 'card', paywall: true });
    expect(menuSections(false).some((section) => section.id === 'subscription')).toBe(false);
    expect(menuSections(false).some((section) => section.id === 'you')).toBe(true);
    expect(readFileSync('src/ui/SectionDrawer.tsx', 'utf8')).toContain('menuSections(paywallEnabled())');
    expect(readFileSync('src/ui/menuIcons.tsx', 'utf8')).toContain("name === 'card'");
  });

  it('names the plan in every state and always offers the plans screen', () => {
    expect(subscriptionPlanSummary({ comp: { tier: 'pro', expiresAt: null }, row: null, now: NOW })).toMatchObject({
      title: 'Pro · Free tester access',
      hasPlan: true,
    });
    expect(subscriptionPlanSummary({ comp: { tier: 'pro', expiresAt: null }, row: null, now: NOW }).detail).toContain('no end date');
    expect(subscriptionPlanSummary({ comp: { tier: 'standard', expiresAt: '2027-01-31T00:00:00Z' }, row: null, now: NOW }).detail).toContain('31 January 2027');
    expect(subscriptionPlanSummary({ comp: null, row: row({ isTrial: true }), now: NOW })).toMatchObject({ title: 'Standard · Free trial', hasPlan: true });
    expect(subscriptionPlanSummary({ comp: null, row: row({ productId: PRO_PRODUCT_ID }), now: NOW }).title).toBe('Pro · Active');
    expect(subscriptionPlanSummary({ comp: null, row: null, now: NOW })).toMatchObject({ title: 'No plan yet', hasPlan: false });
    expect(subscriptionPlanSummary({ comp: null, row: row({ status: 'expired' }), now: NOW })).toMatchObject({ title: 'Standard · Expired', hasPlan: false });
    expect(plansButtonLabel(true)).toBe('Upgrade or change plan');
    expect(plansButtonLabel(false)).toBe('See plans and prices');
  });

  it('opens the paywall from the screen whatever the subscription state, and keeps one entry on You', () => {
    const screen = readFileSync('src/app/(main)/subscription.tsx', 'utf8');
    expect(screen).toContain("router.push('/paywall'");
    expect(screen).not.toMatch(/subscribed \?/);
    expect(screen).toContain('restoreSubscription(');
    expect(readFileSync('src/app/paywall.tsx', 'utf8')).toContain('restoreSubscription(');
    const profile = readFileSync('src/app/(main)/profile.tsx', 'utf8');
    expect(profile.match(/router\.push\('\/subscription'/g)).toHaveLength(1);
    expect(profile).not.toContain('Change plan');
    // A subscribed person on /paywall is not bounced home by the root redirect.
    expect(readFileSync('src/app/_layout.tsx', 'utf8')).not.toMatch(/pathname === '\/paywall'/);
    expect(routeAllowedWithoutSubscription('/paywall')).toBe(true);
  });
});
