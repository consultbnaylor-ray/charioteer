import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { EXPLORING_CARD_HEADLINE, EXPLORING_CARD_LINE, quitCountdown, READY_DATE_HREF, READY_DATE_LABEL, RING_DAYS_TO_GO, RING_DRINK_FREE_WEEK, RING_NO_DATE, RING_WHEN_READY, stageRingContent, todayHero } from '@/ui/todayGlanceStage';

describe('TodayGlance for every stage', () => {
  it('renders the glance for a stage that has not stopped, and keeps the sober ring for stopped', () => {
    expect(todayHero('exploring')).toBe('ready');
    expect(todayHero('trying_to_stop')).toBe('ready');
    expect(todayHero('cutting_down')).toBe('ready');
    expect(todayHero('stopped')).toBe('sober');

    const glance = readFileSync('src/ui/TodayGlance.tsx', 'utf8');
    expect(glance).toContain('if (!profile) return null');
    expect(glance).not.toContain('!showsSoberRecord(profile.stage)');
    expect(glance).toContain("todayHero(profile.stage) === 'sober'");
    expect(glance).toContain('<ReadyGlanceHero now={now} />');
    expect(glance).toContain('<StageGlanceRing');
    expect(glance).toContain('stageRingContent(');
    expect(glance).toContain('EXPLORING_CARD_HEADLINE');
    expect(glance).toContain('EXPLORING_CARD_LINE');
    expect(glance).not.toContain('STAGE_LABELS.exploring');
    expect(glance).not.toContain('Still drinking, just exploring');
    expect(glance).not.toContain('When you’re ready');
    expect(glance).not.toContain('You can look around, talk to Thumos, and decide what you want. Nothing here assumes you have stopped.');
    expect(glance).not.toContain('No date needed. You can decide later, and change this in You.');
    expect(EXPLORING_CARD_HEADLINE).toBe('Still drinking? No problem.');
    expect(EXPLORING_CARD_LINE).toBe('Enjoy the app to get fit and healthy. Come back if you want to quit.');
    expect(glance).toContain('You can set a date when you are ready.');
    expect(glance).toContain('{SUDDEN_STOP_WARNING}');
    expect(glance.indexOf('{SUDDEN_STOP_WARNING}')).toBeGreaterThan(glance.indexOf('<ReadyGlanceHero'));
    expect(glance).toContain('>Cutting down<');
    expect(glance).toContain('{READY_DATE_LABEL}');
    expect(glance).toContain('READY_DATE_HREF');
    expect(readFileSync('src/ui/todayGlanceStage.ts', 'utf8')).toContain(READY_DATE_LABEL);
    expect(READY_DATE_LABEL).toBe('Set a quit date or start the count');
    expect(READY_DATE_HREF).toBe('/profile?section=stage');
    expect(quitCountdown(null)).toBe('No date yet');
    expect(quitCountdown(0)).toBe('Today');
    expect(quitCountdown(1)).toBe('1 day to go');
    expect(quitCountdown(4)).toBe('4 days to go');
    expect(quitCountdown(-1)).toBe('That date has passed');
    expect(stageRingContent({ stage: 'stopped', quitDays: 4, drinkFreeDays: 2 })).toBeNull();
    expect(stageRingContent({ stage: 'trying_to_stop', quitDays: 4, drinkFreeDays: 0 })).toEqual({
      figure: '4',
      label: RING_DAYS_TO_GO,
      fill: 0,
    });
    expect(stageRingContent({ stage: 'trying_to_stop', quitDays: null, drinkFreeDays: 0 })).toEqual({
      figure: '—',
      label: RING_NO_DATE,
      fill: 0,
    });
    expect(stageRingContent({ stage: 'trying_to_stop', quitDays: -1, drinkFreeDays: 0 })?.figure).toBe('—');
    expect(stageRingContent({ stage: 'cutting_down', quitDays: null, drinkFreeDays: 3 })).toEqual({
      figure: '3/7',
      label: RING_DRINK_FREE_WEEK,
      fill: 3 / 7,
    });
    expect(stageRingContent({ stage: 'exploring', quitDays: null, drinkFreeDays: 0 })).toEqual({
      figure: '—',
      label: RING_WHEN_READY,
      fill: 0,
    });
    expect(RING_DAYS_TO_GO).toBe('Days to go');
    expect(RING_DRINK_FREE_WEEK).toBe('Drink-free this week');
    expect(RING_WHEN_READY).toBe('When you’re ready');

    const home = readFileSync('src/app/(main)/home.tsx', 'utf8');
    expect(home).toContain('<TodayGlance now={now} onCorrectDate={openCorrection} />');
    expect(home).not.toContain('sober ? <TodayGlance');
    const landing = home.slice(home.indexOf('return ('), home.indexOf('moreOpen ?'));
    expect(landing).toContain('<TodayGlance now={now} onCorrectDate={openCorrection} />');

    const body = glance.slice(glance.indexOf('return ('), glance.indexOf('<GlanceSheet'));
    const resting = body.indexOf('>Resting HR<');
    const distance = body.indexOf('>Distance<');
    const exercise = body.indexOf('>Exercise minutes<');
    const calories = body.indexOf('>Active calories<');
    const protein = body.indexOf('>Protein<');
    const checkIns = body.indexOf('>Check-ins<');
    const ringFirst = body.indexOf('leadWithStats ? null : ringCard');
    const ringAfterStats = body.indexOf('leadWithStats ? ringCard : null');
    expect(glance.indexOf('const leadWithStats = profile.stage === \'exploring\'')).toBeGreaterThan(-1);
    expect(ringFirst).toBeGreaterThan(-1);
    expect(ringFirst).toBeLessThan(resting);
    expect(ringAfterStats).toBeGreaterThan(checkIns);
    expect(ringAfterStats).toBeLessThan(body.indexOf('<TodayInsightRow'));
    expect(distance).toBeGreaterThan(resting);
    expect(exercise).toBeGreaterThan(distance);
    expect(calories).toBeGreaterThan(exercise);
    expect(protein).toBeGreaterThan(calories);
    expect(checkIns).toBeGreaterThan(protein);
  });
});
