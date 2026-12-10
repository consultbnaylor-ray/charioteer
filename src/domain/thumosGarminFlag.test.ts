import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  asksAboutHealthOrTraining,
  GARMIN_FOLLOW_UP_WINDOW_MS,
  garminRelevantToTurn,
  replyUsedGarminData,
} from '../../supabase/functions/_shared/garminRelevance';
import { GARMIN_INSIGHTS_SENTENCE, THUMOS_GARMIN_NOTE } from '@/domain/garminConnect';
import { showsGarminAttribution } from '@/domain/thumosThread';

const chat = readFileSync('supabase/functions/thumos-chat/index.ts', 'utf8');
const screen = readFileSync('src/app/(main)/thumos.tsx', 'utf8');
const migration = readFileSync('supabase/migrations/20261205170000_thumos_used_garmin_data.sql', 'utf8');

describe('Garmin readings go into a Thumos prompt only for health or training turns', () => {
  it('keeps breathing, cravings and general chat free of Garmin data', () => {
    for (const text of [
      'What do you think of Wim Hof breathing?',
      'Can you take me through box breathing?',
      'I really want a drink tonight',
      'Feeling low today, not sure why',
      'What should I cook for dinner?',
      'Tell me a Stoic quote',
    ]) {
      expect(asksAboutHealthOrTraining(text), text).toBe(false);
    }
  });

  it('brings Garmin data in for health, sleep and training questions', () => {
    for (const text of [
      'How did I sleep last night?',
      'Is my resting heart rate going down?',
      'Was my run on Tuesday too hard?',
      'What does my HRV say about recovery?',
      'How many steps did I do this week?',
      'Should I train today or take a rest day?',
      'Why is my Body Battery so low?',
      'How is my VO2 max looking?',
    ]) {
      expect(asksAboutHealthOrTraining(text), text).toBe(true);
    }
  });

  it('matches whole words only', () => {
    expect(asksAboutHealthOrTraining('That was a thrilling chapter')).toBe(false);
    expect(asksAboutHealthOrTraining('I feel stranded')).toBe(false);
    expect(asksAboutHealthOrTraining('')).toBe(false);
  });

  it('counts a short follow-up to a recent health question, and nothing older', () => {
    const now = new Date('2026-12-05T16:00:00Z');
    const recent = [{ role: 'user', content: 'How did I sleep?', createdAt: '2026-12-05T15:50:00Z' }];
    expect(garminRelevantToTurn({ text: 'And the night before?', history: recent, now })).toBe(true);
    const old = [{ role: 'user', content: 'How did I sleep?', createdAt: new Date(now.getTime() - GARMIN_FOLLOW_UP_WINDOW_MS - 1000).toISOString() }];
    expect(garminRelevantToTurn({ text: 'And the night before?', history: old, now })).toBe(false);
    const general = [{ role: 'user', content: 'Teach me Wim Hof breathing', createdAt: '2026-12-05T15:55:00Z' }];
    expect(garminRelevantToTurn({ text: 'Thanks, what next?', history: general, now })).toBe(false);
  });

  it('uses the newest user message as the follow-up anchor', () => {
    const now = new Date('2026-12-05T16:00:00Z');
    const history = [
      { role: 'user', content: 'How did I sleep?', createdAt: '2026-12-05T15:40:00Z' },
      { role: 'assistant', content: 'About seven hours.', createdAt: '2026-12-05T15:40:01Z' },
      { role: 'user', content: 'Teach me box breathing', createdAt: '2026-12-05T15:58:00Z' },
    ];
    expect(garminRelevantToTurn({ text: 'Go on', history, now })).toBe(false);
  });

  it('marks only model replies that had Garmin readings in their prompt', () => {
    expect(replyUsedGarminData({ modelAnswered: true, role: 'assistant', garminInPrompt: true })).toBe(true);
    expect(replyUsedGarminData({ modelAnswered: true, role: 'assistant', garminInPrompt: false })).toBe(false);
    expect(replyUsedGarminData({ modelAnswered: false, role: 'assistant', garminInPrompt: true })).toBe(false);
    expect(replyUsedGarminData({ modelAnswered: true, role: 'offline', garminInPrompt: true })).toBe(false);
  });
});

describe('thumos-chat stores the flag on each reply', () => {
  it('gates every Garmin source in the prompt on the turn', () => {
    expect(chat).toContain('const garminForTurn = shareHealth && garminRelevantToTurn(');
    expect(chat).toContain('const garminActivities = garminForTurn ? await garminActivitiesForUser(userClient, userId) : [];');
    expect(chat).toContain('}, healthToday, healthRows, garminForTurn);');
    expect(chat).toContain('garmin: garminForTurn,');
  });

  it('saves used_garmin_data and still saves before the migration runs', () => {
    expect(chat).toContain('used_garmin_data: input.usedGarminData === true');
    expect(chat).toContain("missingColumn(first.message, 'used_garmin_data')");
    expect(chat).toContain('usedGarminData,');
  });

  it('adds a defaulted column and backfills older replies conservatively', () => {
    expect(migration).toContain('add column if not exists used_garmin_data boolean not null default false');
    expect(migration).toContain("reply.role = 'assistant'");
    expect(migration).toContain('profile.consent_health = true');
    expect(migration).toContain('Not applied from this repo.');
  });
});

describe('the app shows Garmin attribution under flagged replies only', () => {
  it('needs an assistant reply that used Garmin data', () => {
    expect(showsGarminAttribution({ role: 'assistant', content: 'You slept seven hours.', usedGarminData: true })).toBe(true);
    expect(showsGarminAttribution({ role: 'assistant', content: 'Breathe in for four.', usedGarminData: false })).toBe(false);
    expect(showsGarminAttribution({ role: 'assistant', content: 'Breathe in for four.' })).toBe(false);
    expect(showsGarminAttribution({ role: 'user', content: 'How did I sleep?', usedGarminData: true })).toBe(false);
    expect(showsGarminAttribution({ role: 'offline', content: 'Offline.', usedGarminData: true })).toBe(false);
  });

  it('renders the note per reply, inside that reply\'s bubble, not once for the whole thread', () => {
    expect(screen).toContain('<ThumosGarminNote show={!mine && garmin} />');
    expect(screen).toContain('garmin={showsGarminAttribution(message)}');
    expect(screen).not.toContain('<ThumosGarminNote show={garminNote} />');
    expect(screen).not.toContain('garminContextHasReadings');
    // The note sits inside the bubble body, before the bubble frame closes,
    // so it cannot read as a screen footer between the last reply and the input.
    const bubble = screen.slice(screen.indexOf('function Bubble('), screen.indexOf('function EarlierDay('));
    const note = bubble.indexOf('<ThumosGarminNote');
    const more = bubble.indexOf('accessibilityLabel="More"');
    const paused = bubble.indexOf('<PausedCoachingLink />');
    expect(note).toBeGreaterThan(more);
    expect(note).toBeLessThan(paused);
    expect(bubble.slice(more, note)).toContain(') : null}');
    expect(bubble.slice(note, paused).match(/<\/View>/g)?.length).toBe(2);
  });

  it('the live and pending bubbles never carry the note until the saved, flagged reply arrives', () => {
    expect(screen).toContain("<Bubble mine={false} text={liveReply || statusLine || 'Waiting for Thumos…'} />");
    expect(screen).toContain('<Bubble mine text={outgoing} />');
  });

  it('uses Ben\'s approved Thumos line and keeps Garmin\'s own sentence for other uses', () => {
    expect(THUMOS_GARMIN_NOTE).toBe('This response has been produced, in part, by analysis of your Garmin data');
    expect(GARMIN_INSIGHTS_SENTENCE).toBe('Insights derived in part from Garmin device-sourced data.');
    expect(THUMOS_GARMIN_NOTE).not.toBe(GARMIN_INSIGHTS_SENTENCE);
  });
});
