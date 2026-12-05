import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  ANGLE_VARIATION_LINE,
  buildChatCompletionBody,
  buildSystemPrompt,
  clipPhrase,
  historyTurnsForModel,
  isNonModelCoachReply,
  pickScriptedCoachReply,
  recentCoachSketch,
  replyRepeatsRecent,
  SCRIPTED_COACH_REPLIES,
  SCRIPTED_COACH_REPLY,
  THUMOS_CHAT,
} from './thumos';
import {
  COACH_AI_UNAVAILABLE,
  COACH_AI_UNAVAILABLE_REPLIES,
  pickUnavailableCoachReply,
} from '../../supabase/functions/_shared/aiUnavailable.ts';
import { CRISIS_STATIC_REPLY } from './tierLimits';

describe('Thumos varies its replies', () => {
  it('tells the model about recent openings and to change the angle', () => {
    const earlier = [
      'A practical plan helps here. Eat first, have a line ready, and leave with a friend. I will be here afterwards.',
      'That work do is coming up soon. Decide the drink order tonight and tell one ally. You already know the exit.',
    ];
    const prompt = buildSystemPrompt('CONTEXT', 'growth', undefined, { recentAssistant: earlier });
    expect(prompt).toContain('RECENT COACH REPLIES');
    expect(prompt).toContain('Opened "A practical plan helps here."');
    expect(prompt).toContain('last time you mentioned the work do');
    expect(prompt).toContain(ANGLE_VARIATION_LINE);
    expect(prompt).toContain('Do not restart a full before-during-after plan');
    expect(prompt).toContain('2 or 3 fresh reasons they can get through it');
    expect(prompt).toContain('generic reassurance');
    expect(prompt).not.toContain('Cover what is relevant, briefly:');
    expect(prompt).not.toContain('3 to 5 concise, personalised');
    expect(prompt).toContain('A short, natural callback');
    // No new categories of personal data: the sketch only uses text already in the replies.
    expect(recentCoachSketch(earlier)).not.toMatch(/email|phone|address|heart rate|steps/i);
  });

  it('asks for reasons from their own evidence when there is no earlier coach reply', () => {
    const first = buildSystemPrompt('CONTEXT', 'steady');
    expect(first).toContain('2 or 3 concrete reasons');
    expect(first).toContain('why they can get through it');
    expect(first).toContain('Do not produce a before-during-after list');
    expect(first).toContain('reason from their own evidence in CONTEXT before giving advice');
    expect(first).toContain(ANGLE_VARIATION_LINE);
    expect(first).not.toContain('RECENT COACH REPLIES');
    expect(first).not.toContain('Cover what is relevant, briefly:');
    expect(first).not.toContain('3 to 5 concise, personalised');
  });

  it('leaves crisis wording unchanged and does not add variation there', () => {
    const crisis = buildSystemPrompt('CONTEXT', 'support', undefined, { selfHarm: true });
    expect(crisis).toContain('Keep the focus solely on the person and getting help now.');
    expect(crisis).not.toContain('Vary the angle');
    expect(crisis).not.toContain('RECENT COACH REPLIES');
    expect(crisis).not.toContain('EVENT PREPARATION');
    expect(CRISIS_STATIC_REPLY).toContain('Samaritans');
  });

  it('drops scripted and offline fallbacks from the model history, and keeps real turns', () => {
    expect(isNonModelCoachReply({ role: 'offline', content: 'Any leftover line.' })).toBe(true);
    expect(isNonModelCoachReply({ role: 'assistant', content: SCRIPTED_COACH_REPLY })).toBe(true);
    expect(isNonModelCoachReply({ role: 'assistant', content: COACH_AI_UNAVAILABLE })).toBe(true);
    expect(isNonModelCoachReply({ role: 'assistant', content: 'A short walk before you go can take the edge off.' })).toBe(false);

    const history = historyTurnsForModel([
      { role: 'user', content: 'First event is at work.', createdAt: '2026-11-24T12:22:00.000Z' },
      { role: 'assistant', content: 'A practical plan helps here. Eat first and have a line ready.', createdAt: '2026-11-24T12:22:01.000Z' },
      { role: 'user', content: 'Are you there?', createdAt: '2026-11-27T08:25:01.000Z' },
      { role: 'offline', content: SCRIPTED_COACH_REPLY, createdAt: '2026-11-27T08:25:01.001Z' },
      { role: 'user', content: 'Checking in again.', createdAt: '2026-11-27T16:53:13.000Z' },
      { role: 'assistant', content: COACH_AI_UNAVAILABLE, createdAt: '2026-11-27T16:53:13.001Z' },
    ]);
    expect(history.map((turn) => turn.role)).toEqual(['user', 'assistant']);
    expect(history[0]?.content).toBe('First event is at work.');
    expect(history[1]?.content).toContain('A practical plan helps here');
  });

  it('sets a modest temperature only when Thumos asks for one', () => {
    expect(THUMOS_CHAT.temperature).toBe(1.1);
    const thumos = buildChatCompletionBody({
      system: 'Be brief.',
      history: [],
      user: 'Hello',
      stream: true,
      temperature: THUMOS_CHAT.temperature,
    });
    expect(thumos.temperature).toBe(1.1);
    const meal = buildChatCompletionBody({
      system: 'Estimate the meal.',
      history: [],
      user: 'Toast',
      stream: false,
    });
    expect(meal.temperature).toBeUndefined();
    const chat = readFileSync('supabase/functions/thumos-chat/index.ts', 'utf8');
    expect(chat).toContain('temperature: THUMOS_CHAT.temperature');
  });

  it('catches a reused opening even when the rest of the reply is slightly different', () => {
    const first = 'A practical plan will help on the night. Eat something solid, have a line ready, and leave with a friend.';
    const second = 'A practical plan will help on the night. You could also step outside for a minute if it gets loud.';
    expect(replyRepeatsRecent(second, [first])).toBe(true);
    expect(replyRepeatsRecent(
      'What feels hardest about walking in? We can plan just that part.',
      [first],
    )).toBe(false);
  });

  it('rotates scripted and resting fallbacks without repeating the last one, and keeps the helpline', () => {
    expect(SCRIPTED_COACH_REPLIES).toHaveLength(4);
    expect(SCRIPTED_COACH_REPLIES[0]).toBe(SCRIPTED_COACH_REPLY);
    expect(new Set(SCRIPTED_COACH_REPLIES).size).toBe(4);
    const first = pickScriptedCoachReply([]);
    const second = pickScriptedCoachReply([first]);
    const third = pickScriptedCoachReply([first, second]);
    expect(first).toBe(SCRIPTED_COACH_REPLY);
    expect(second).not.toBe(first);
    expect(third).not.toBe(second);
    for (const line of SCRIPTED_COACH_REPLIES) {
      expect(line).toContain('This is not the AI.');
      expect(line).toContain('999');
      expect(line).toContain('NHS 111');
      expect(line).toContain('116 123');
    }
    expect(COACH_AI_UNAVAILABLE_REPLIES).toHaveLength(4);
    expect(pickUnavailableCoachReply([])).toBe(COACH_AI_UNAVAILABLE);
    expect(pickUnavailableCoachReply([COACH_AI_UNAVAILABLE])).not.toBe(COACH_AI_UNAVAILABLE);
    for (const line of COACH_AI_UNAVAILABLE_REPLIES) {
      expect(line).toContain('999');
      expect(line).toContain('116 123');
    }
    expect(clipPhrase('One two three four five six seven eight nine ten eleven twelve thirteen', 12))
      .toBe('One two three four five six seven eight nine ten eleven twelve…');
  });

  it('keeps the anti-repeat sketch when recent replies exist, and still asks for unused evidence', () => {
    const earlier = [
      'A quick strength session or run today could help steady your nerves before heading out. Choose your alcohol-free drink in advance and tell a friend you are driving.',
    ];
    const prompt = buildSystemPrompt('CONTEXT', 'support', undefined, {
      supportShape: 'planning',
      recentAssistant: earlier,
    });
    expect(prompt).toContain('RECENT COACH REPLIES');
    expect(prompt).toContain('Opened "A quick strength session or run today could help steady your nerves');
    expect(prompt).toContain(ANGLE_VARIATION_LINE);
    expect(prompt).toContain('Do not restart a full before-during-after plan or a generic checklist');
    expect(prompt).toContain('that the last reply did not already use');
    expect(prompt).not.toContain('Cover what is relevant, briefly:');
  });

});
