import { describe, expect, it } from 'vitest';

import { ROUTINE_CATALOGUE, findRoutineSession, playableSteps, setRoundOfSteps } from './catalogue';
import { advance, createPlayer, progressFocus, skipRest, type PlayerState } from './player';

/** The same calls, in the same order, as RoutinePlayer: route params -> session -> steps -> player. */
function openPlayer(programmeId: string, levelId: string, day: string, option?: string) {
  const session = findRoutineSession(ROUTINE_CATALOGUE, programmeId, levelId, Number(day), option);
  if (!session) throw new Error(`no session ${programmeId} ${levelId} ${day}`);
  const steps = playableSteps(session);
  const clocks = steps.map((step) => ({ seconds: step.seconds }));
  const rounds = setRoundOfSteps(session, steps);
  return { session, steps, clocks, rounds, player: createPlayer(clocks, session.level.restSeconds) };
}

/** Done, then let the rest run out, as on the phone. */
function doneAndRest(state: PlayerState, clocks: { seconds: number | null }[]): PlayerState {
  const after = advance(state, clocks).state;
  return after.phase === 'rest' ? skipRest(after, clocks).state : after;
}

describe('guided routine player path', () => {
  it('Build arm muscle, Advanced, Day 1: Done on bicep curls set 1 goes to hammer curls set 1, and the label says Round 1 of 4', () => {
    const run = openPlayer('build-arm-muscle', 'advanced', '1');
    const names = run.steps.map((step) => step.name);
    expect(run.rounds).not.toBeNull();
    const roundCount = Math.max(...run.rounds!) + 1;
    expect(roundCount).toBe(4);

    let state = run.player;
    expect(run.steps[state.index]).toMatchObject({ exerciseId: 'bicep-curl', setIndex: 0 });
    expect(run.rounds![state.index]).toBe(0);

    state = doneAndRest(state, run.clocks);
    expect(run.steps[state.index]).toMatchObject({ exerciseId: 'hammer-curl', setIndex: 0 });
    expect(progressFocus(state, names)).toMatchObject({ groupIndex: 1, setInGroup: 0 });

    const order: string[] = [run.steps[0]!.exerciseId, run.steps[state.index]!.exerciseId];
    while (state.phase !== 'done' && order.length < 8) {
      state = doneAndRest(state, run.clocks);
      order.push(run.steps[state.index]!.exerciseId);
    }
    expect(order).toEqual([
      'bicep-curl', 'hammer-curl', 'diamond-push-up', 'tricep-dip', 'overhead-triceps-extension', 'push-up', 'bicep-curl', 'hammer-curl',
    ]);
    // Step 7 is the start of round 2.
    expect(run.rounds![6]).toBe(1);
    expect(run.steps[6]).toMatchObject({ exerciseId: 'bicep-curl', setIndex: 1 });
  });

  it('every set-based strength day goes round its moves and has a round label', () => {
    let checked = 0;
    for (const programme of ROUTINE_CATALOGUE.programmes) {
      if (programme.sessionType !== 'strength') continue;
      for (const level of programme.levels) {
        for (const day of level.days) {
          const run = openPlayer(programme.id, level.id, String(day.day));
          const sets = Math.max(...run.steps.map((step) => step.setCount));
          if (level.rounds > 1 || sets <= 1) {
            expect(run.rounds, `${programme.id} ${level.id} ${day.day}`).toBeNull();
            continue;
          }
          checked += 1;
          expect(run.rounds, `${programme.id} ${level.id} ${day.day}`).not.toBeNull();
          // Done on the first set never lands on the same move again.
          const next = doneAndRest(run.player, run.clocks);
          expect(run.steps[next.index]!.exerciseId, `${programme.id} ${level.id} ${day.day}`).not.toBe(run.steps[0]!.exerciseId);
          // No move does two sets back to back unless it is the only one left.
          run.steps.forEach((step, index) => {
            const prev = run.steps[index - 1];
            if (!prev || prev.exerciseId !== step.exerciseId) return;
            const othersLeft = run.steps.slice(index).some((later) => later.exerciseId !== step.exerciseId);
            expect(othersLeft, `${programme.id} ${level.id} ${day.day} ${step.exerciseId}`).toBe(false);
          });
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(20);
  });
});
