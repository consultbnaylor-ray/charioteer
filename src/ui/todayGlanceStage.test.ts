import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { quitCountdown, READY_DATE_HREF, READY_DATE_LABEL, todayHero } from '@/ui/todayGlanceStage';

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
    expect(glance).toContain('When you’re ready');
    expect(glance).toContain('You can look around, talk to Thumos, and decide what you want. Nothing here assumes you have stopped.');
    expect(glance).toContain('No date needed. You can decide later, and change this in You.');
    expect(glance).toContain('You can set a date when you are ready.');
    expect(glance).toContain('{SUDDEN_STOP_WARNING}');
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

    const home = readFileSync('src/app/(main)/home.tsx', 'utf8');
    expect(home).toContain('<TodayGlance now={now} onCorrectDate={openCorrection} />');
    expect(home).not.toContain('sober ? <TodayGlance');
    const landing = home.slice(home.indexOf('return ('), home.indexOf('moreOpen ?'));
    expect(landing).toContain('<TodayGlance now={now} onCorrectDate={openCorrection} />');

    const body = glance.slice(glance.indexOf('return ('), glance.indexOf('<GlanceSheet'));
    const hero = body.indexOf('<ReadyGlanceHero');
    const resting = body.indexOf('>Resting HR<');
    const distance = body.indexOf('>Distance<');
    const exercise = body.indexOf('>Exercise minutes<');
    const calories = body.indexOf('>Active calories<');
    const protein = body.indexOf('>Protein<');
    const checkIns = body.indexOf('>Check-ins<');
    expect(hero).toBeGreaterThan(-1);
    expect(resting).toBeGreaterThan(hero);
    expect(distance).toBeGreaterThan(resting);
    expect(exercise).toBeGreaterThan(distance);
    expect(calories).toBeGreaterThan(exercise);
    expect(protein).toBeGreaterThan(calories);
    expect(checkIns).toBeGreaterThan(protein);
  });
});
