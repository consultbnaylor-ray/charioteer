import { describe, expect, it } from 'vitest';

import type { PlannedSession } from '@/domain/plannedSession';

import {
  LOCAL_LOG_LIMIT,
  NOTHING_SAVED_LINE,
  parseLocalLogs,
  planGuidedLog,
  saveGuidedCompletion,
  saveStatusLine,
  type GuidedCompletion,
  type GuidedSaveDeps,
} from './logSession';

const started = '2026-12-04T12:00:00.000Z';
const ended = '2026-12-04T12:12:00.000Z';

function completion(partial: Partial<GuidedCompletion> = {}): GuidedCompletion {
  return {
    programmeId: 'arms',
    programmeName: 'Arms',
    levelId: 'beginner',
    levelName: 'Beginner',
    day: 1,
    sessionType: 'strength',
    startedAt: started,
    endedAt: ended,
    exercisesCompleted: 4,
    exerciseCount: 4,
    ...partial,
  };
}

function session(partial: Partial<PlannedSession> = {}): PlannedSession {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    sessionType: 'strength',
    startsAt: '2026-12-04T18:00:00.000Z',
    durationMinutes: 45,
    note: '',
    plannedEffort: null,
    doneAt: null,
    ...partial,
  };
}

function memory(existing: readonly PlannedSession[] = []) {
  const saves: unknown[] = [];
  const updates: unknown[] = [];
  let raw: string | null = null;
  const deps: GuidedSaveDeps = {
    existing,
    id: '33333333-3333-4333-8333-333333333333',
    async savePlannedSession(input) {
      saves.push(input);
    },
    async updatePlannedSession(id, input) {
      updates.push({ id, input });
    },
    async readLocal() {
      return raw;
    },
    async writeLocal(value) {
      raw = value;
    },
  };
  return { deps, saves, updates, read: () => raw };
}

describe('guided routine log', () => {
  it('creates a done strength plan when the session is at least 10 minutes', async () => {
    const store = memory();
    const result = await saveGuidedCompletion(store.deps, completion());
    expect(result).toEqual({ where: 'calendar', action: 'created', sessionType: 'strength', minutes: 12 });
    expect(store.saves).toEqual([{
      id: store.deps.id,
      sessionType: 'strength',
      startsAt: started,
      durationMinutes: 12,
      note: 'Arms · Beginner · Day 1',
      plannedEffort: 'easy',
    }]);
    expect(store.updates).toEqual([{
      id: store.deps.id,
      input: {
        sessionType: 'strength',
        startsAt: started,
        durationMinutes: 12,
        note: 'Arms · Beginner · Day 1',
        plannedEffort: 'easy',
        doneAt: ended,
      },
    }]);
    expect(saveStatusLine(result)).toBe('Saved on your workout calendar as Strength, 12 min.');
    expect(saveStatusLine(result).toLowerCase()).not.toContain('calor');
  });

  it('marks today\u2019s open plan done, and stores a short session on the phone', async () => {
    const open = session();
    const store = memory([open, session({ id: '44444444-4444-4444-8444-444444444444', doneAt: ended, note: 'Already' })]);
    const done = await saveGuidedCompletion(store.deps, completion({ exercisesCompleted: 4 }));
    expect(done).toMatchObject({ where: 'calendar', action: 'completed', minutes: 12 });
    expect(store.saves).toEqual([]);
    expect(store.updates).toEqual([{
      id: open.id,
      input: expect.objectContaining({ doneAt: ended, durationMinutes: 12, note: 'Arms · Beginner · Day 1' }),
    }]);
    expect(saveStatusLine(done)).toBe("Marked today's Strength session done. 12 min on the calendar.");

    const noted = memory([session({ note: 'Pads' })]);
    await saveGuidedCompletion(noted.deps, completion());
    expect(noted.updates[0]).toMatchObject({ input: { note: 'Pads', doneAt: ended } });

    const hiit = memory();
    const hiitResult = await saveGuidedCompletion(hiit.deps, completion({
      programmeId: 'home-gym-hiit',
      programmeName: 'Home-gym HIIT',
      sessionType: 'hiit',
      levelId: 'advanced',
    }));
    expect(hiitResult).toMatchObject({ sessionType: 'hiit' });
    expect(hiit.saves[0]).toMatchObject({ sessionType: 'hiit', plannedEffort: 'hard' });

    const short = memory([open]);
    const kept = await saveGuidedCompletion(short.deps, completion({ endedAt: '2026-12-04T12:06:00.000Z' }));
    expect(kept).toEqual({ where: 'phone', reason: 'short' });
    expect(short.saves).toEqual([]);
    expect(short.updates).toEqual([]);
    const logs = parseLocalLogs(short.read());
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ reason: 'short', durationSeconds: 360, exercisesCompleted: 4 });
    expect(saveStatusLine(kept)).toContain('starts at 10 minutes');
    expect(NOTHING_SAVED_LINE).toContain('Tick Done');
  });

  it('keeps the phone copy when the calendar write fails, and drops a bad local row', async () => {
    const store = memory();
    store.deps.savePlannedSession = async () => {
      throw new Error('offline');
    };
    const failed = await saveGuidedCompletion(store.deps, completion());
    expect(failed).toEqual({ where: 'phone', reason: 'save-failed' });
    expect(parseLocalLogs(store.read())[0]).toMatchObject({ reason: 'save-failed' });
    expect(saveStatusLine(failed)).toBe('Saved on this phone. The calendar did not update.');

    const long = planGuidedLog({
      completion: completion({ endedAt: '2026-12-04T16:30:00.000Z' }),
      existing: [],
      id: '55555555-5555-4555-8555-555555555555',
    });
    expect(long.where).toBe('phone');
    if (long.where === 'phone') expect(long.reason).toBe('long');

    const otherDay = planGuidedLog({
      completion: completion(),
      existing: [session({ startsAt: '2026-12-03T12:00:00.000Z' })],
      id: store.deps.id,
    });
    expect(otherDay).toMatchObject({ where: 'calendar', action: 'created' });

    const junk = JSON.stringify([{ reason: 'nope' }, parseLocalLogs(store.read())[0]]);
    expect(parseLocalLogs(junk)).toHaveLength(1);
    expect(parseLocalLogs('not json')).toEqual([]);

    const pile = memory();
    for (let index = 0; index < LOCAL_LOG_LIMIT + 2; index += 1) {
      await saveGuidedCompletion(
        { ...pile.deps, id: `row-${index}` },
        completion({ endedAt: '2026-12-04T12:04:00.000Z' }),
      );
    }
    expect(parseLocalLogs(pile.read())).toHaveLength(LOCAL_LOG_LIMIT);
    expect(parseLocalLogs(pile.read())[0]?.id).toBe('row-2');
  });
});
