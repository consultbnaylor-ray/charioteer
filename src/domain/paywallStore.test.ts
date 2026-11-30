import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { locationPurposeForBuild } from '@/config/speechProfile';
import { LOCATION_WHEN_IN_USE } from '@/domain/outdoorRoute';
import {
  PRICES_LOADING_NOTE,
  formatLikeStorePrice,
  planPriceLine,
  selectedPlanDisclosure,
  storeSavingLine,
  tierAllowanceLines,
} from '@/domain/subscription';
import { TIER_LIMITS } from '@/domain/tierLimits';

describe('plan prices come only from the store', () => {
  it('writes the saving in the storefront currency, never as US$', () => {
    expect(storeSavingLine({ yearlyAmount: 39.99, monthlyAmount: 3.99, monthlyDisplayPrice: '£3.99', currency: 'GBP' }))
      .toBe('Save £7.89 compared with paying monthly for 12 months');
    expect(storeSavingLine({ yearlyAmount: 39.99, monthlyAmount: 3.99, monthlyDisplayPrice: '$3.99', currency: 'USD' }))
      .toBe('Save $7.89 compared with paying monthly for 12 months');
    expect(storeSavingLine({ yearlyAmount: 39.99, monthlyAmount: 4.99, monthlyDisplayPrice: '4,99 €', currency: 'EUR' }))
      .toBe('Save 19,89 € compared with paying monthly for 12 months');
  });

  it('falls back to the narrow symbol of the store currency code, and says nothing without one', () => {
    expect(storeSavingLine({ yearlyAmount: 39.99, monthlyAmount: 3.99, monthlyDisplayPrice: 'Free', currency: 'USD' }))
      .toBe('Save $7.89 compared with paying monthly for 12 months');
    expect(storeSavingLine({ yearlyAmount: 39.99, monthlyAmount: 3.99, monthlyDisplayPrice: null, currency: null })).toBeNull();
    expect(storeSavingLine({ yearlyAmount: 50, monthlyAmount: 3.99, monthlyDisplayPrice: '£3.99', currency: 'GBP' })).toBeNull();
  });

  it('keeps whole-number storefronts whole', () => {
    expect(formatLikeStorePrice(1200, '¥600')).toBe('¥1200');
  });

  it('has no hardcoded currency on the plans screen or in its helpers', () => {
    const screen = readFileSync('src/app/paywall.tsx', 'utf8');
    expect(screen).not.toMatch(/US\$|£\d|\$\d/);
    expect(PRICES_LOADING_NOTE).not.toMatch(/[£$€]/);
  });
});

describe('the disclosure follows the selected plan', () => {
  it('names the plan and its own period', () => {
    const max = selectedPlanDisclosure({ planName: 'Charioteer Max', displayPrice: '£39.99', periodUnit: 'month', freeTrial: true });
    expect(max).toContain('Charioteer Max: free for 1 week, then £39.99 per month.');
    expect(max).not.toContain('per year');
    const yearly = selectedPlanDisclosure({ planName: 'Charioteer Standard', displayPrice: '£39.99', periodUnit: 'year', freeTrial: false });
    expect(yearly.startsWith('Charioteer Standard: £39.99 per year.')).toBe(true);
    expect(yearly).toContain('renews automatically');
  });

  it('writes the card price with the period from StoreKit, in any case', () => {
    expect(planPriceLine('£6.99', 'MONTH')).toBe('£6.99 a month');
    expect(planPriceLine('£39.99', 'year')).toBe('£39.99 a year');
  });

  it('lists what each tier allows from the enforced limits', () => {
    expect(tierAllowanceLines(TIER_LIMITS.max)).toEqual([
      '150 coach messages a day',
      '30 meal photo estimates a day',
      '30 health plans a month',
    ]);
  });

  it('renders the disclosure from the selected plan only', () => {
    const screen = readFileSync('src/app/paywall.tsx', 'utf8');
    expect(screen).toContain('selectedPlanDisclosure({ planName: selectedName, displayPrice: selected.displayPrice, periodUnit: selected.periodUnit, freeTrial })');
    expect(screen).toContain("accessibilityState={{ selected: chosen, checked: chosen }}");
  });
});

describe('store build location purpose', () => {
  it('drops spoken updates from the location text when the build cannot speak', () => {
    const store = locationPurposeForBuild('store', LOCATION_WHEN_IN_USE, false);
    expect(store).not.toContain('spoken');
    expect(store).toContain('to track your distance and time, including when the screen is locked');
    expect(locationPurposeForBuild(undefined, LOCATION_WHEN_IN_USE, false)).toBe(store);
  });

  it('keeps the TestFlight text, and the full text once the ducking gate passes', () => {
    expect(locationPurposeForBuild('testflight', LOCATION_WHEN_IN_USE, false)).toBe(LOCATION_WHEN_IN_USE);
    expect(locationPurposeForBuild('store', LOCATION_WHEN_IN_USE, true)).toBe(LOCATION_WHEN_IN_USE);
  });

  it('hides the spoken choice where speech is off', () => {
    for (const path of ['src/app/(main)/activity.tsx', 'src/app/(main)/gym-session.tsx', 'src/ui/ActivityUpdatesCard.tsx']) {
      const source = readFileSync(path, 'utf8');
      expect(source).toContain('TESTFLIGHT_SPEECH_ON ? (');
    }
  });
});
