import { describe, expect, it } from 'vitest';

import type { PlannedSession } from '@/domain/plannedSession';

import {
  LOCAL_LOG_LIMIT,
  NOTHING_SAVED_LINE,
  parseLocalLogs,
  planGuidedLog,
  saveGuidedCompletion,
  saveFailed,
  saveStatusLine,
  SAVED_TO_WORKOUTS_LINE,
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
  it('creates a done strength plan in IronFire Workouts', async () => {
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
    expect(saveStatusLine(result)).toBe('Saved to IronFire Workouts.');
    expect(SAVED_TO_WORKOUTS_LINE).toBe('Saved to IronFire Workouts.');
    expect(saveFailed(result)).toBe(false);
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
    expect(saveStatusLine(done)).toBe('Saved to IronFire Workouts.');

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

    // A short routine now goes to IronFire Workouts too (1 minute and up).
    const short = memory([open]);
    const shortDone = await saveGuidedCompletion(short.deps, completion({ endedAt: '2026-12-04T12:06:00.000Z' }));
    expect(shortDone).toMatchObject({ where: 'calendar', action: 'completed', minutes: 6 });
    expect(short.updates[0]).toMatchObject({ input: { durationMinutes: 6, doneAt: '2026-12-04T12:06:00.000Z' } });

    // Under a minute stays on the phone.
    const tiny = memory([open]);
    const kept = await saveGuidedCompletion(tiny.deps, completion({ endedAt: '2026-12-04T12:00:20.000Z' }));
    expect(kept).toEqual({ where: 'phone', reason: 'short' });
    expect(tiny.saves).toEqual([]);
    expect(tiny.updates).toEqual([]);
    const logs = parseLocalLogs(tiny.read());
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ reason: 'short', durationSeconds: 20, exercisesCompleted: 4 });
    expect(saveStatusLine(kept)).toBe('Saved on this phone. IronFire Workouts needs at least 1 minute, so this one stays here.');

    // Before the one-minute migration is applied the table refuses under 10 minutes: kept on the phone, as before.
    const refused = memory();
    refused.deps.savePlannedSession = async () => {
      throw new Error('new row violates check constraint "planned_sessions_duration_minutes_check"');
    };
    const notTaken = await saveGuidedCompletion(refused.deps, completion({ endedAt: '2026-12-04T12:06:00.000Z' }));
    expect(notTaken).toEqual({ where: 'phone', reason: 'short-refused' });
    expect(parseLocalLogs(refused.read())[0]).toMatchObject({ reason: 'short-refused', durationSeconds: 360 });
    expect(saveStatusLine(notTaken)).toBe("Saved on this phone. IronFire Workouts didn't take this short session, so it stays here.");
    expect(saveFailed(notTaken)).toBe(false);
    for (const line of [saveStatusLine(kept), saveStatusLine(notTaken)]) expect(line).not.toMatch(/saved to ironfire workouts|account/i);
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
    expect(saveStatusLine(failed)).toBe('Saved on this phone. IronFire Workouts did not update.');
    expect(saveFailed(failed)).toBe(true);

    const long = planGuidedLog({
      completion: completion({ endedAt: '2026-12-04T16:30:00.000Z' }),
      existing: [],
      id: '55555555-5555-4555-8555-555555555555',
    });
    expect(long.where).toBe('phone');
    if (long.where === 'phone') expect(long.reason).toBe('long');
    expect(saveStatusLine({ where: 'phone', reason: 'long' })).toBe('Saved on this phone. IronFire Workouts stops at 240 minutes, so this longer session stays here.');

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
        completion({ endedAt: '2026-12-04T12:00:20.000Z' }),
      );
    }
    expect(parseLocalLogs(pile.read())).toHaveLength(LOCAL_LOG_LIMIT);
    expect(parseLocalLogs(pile.read())[0]?.id).toBe('row-2');
  });
});
