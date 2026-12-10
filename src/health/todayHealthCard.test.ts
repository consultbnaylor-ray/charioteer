import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  TODAY_HEALTH_LINE,
  TODAY_HEALTH_MORE,
  TODAY_HEALTH_UNAVAILABLE_LINE,
  todayHealthView,
} from '@/health/todayHealthCard';

const base = { consent: true, ios: true, syncedAt: null };

describe('Today Apple Health card', () => {
  it('asks for Health access when it has not been asked', () => {
    expect(todayHealthView({ ...base, access: 'prompt' })).toMatchObject({ line: TODAY_HEALTH_LINE, action: 'connect' });
  });

  it('sends a person with health data off to turn it on', () => {
    expect(todayHealthView({ ...base, consent: false, access: 'prompt' }).action).toBe('consent');
  });

  it('offers Settings when access was refused, and no button once connected', () => {
    expect(todayHealthView({ ...base, access: 'denied' }).action).toBe('settings');
    const connected = todayHealthView({ ...base, access: 'connected' });
    expect(connected.action).toBeNull();
    expect(connected.line).toBe(TODAY_HEALTH_LINE);
  });

  it('says plainly when Apple Health is not on the device, instead of hiding the card', () => {
    const view = todayHealthView({ ...base, access: 'unavailable' });
    expect(view.line).toBe(TODAY_HEALTH_UNAVAILABLE_LINE);
    expect(view.line).toContain('not available on this device');
    expect(view.action).toBeNull();
  });

  it('is on Today, always, and its button locks while it waits', () => {
    expect(readFileSync('src/app/(main)/home.tsx', 'utf8')).toContain('<TodayHealthCard />');
    const card = readFileSync('src/ui/TodayHealthCard.tsx', 'utf8');
    expect(card).toContain('busy.current');
    expect(card).toContain('pendingLabel');
    expect(card).toContain('connectAppleHealth');
    expect(card).toContain(TODAY_HEALTH_MORE === 'More about Apple Health' ? "'/health'" : '');
  });
});
