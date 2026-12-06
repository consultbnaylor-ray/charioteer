import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { ROUTINE_CATALOGUE, findRoutineSession, playableSteps } from './catalogue';
import { hardLeftLine } from './copy';
import { blockProgress, createPlayer, roundProgress, tickMove, tickRest, type MoveClock, type PlayerState } from './player';

/** Run a session from the timer alone, one tick a second, and record what the progress row says each second. */
function run(optionId: string | null, levelId = 'advanced') {
  const session = findRoutineSession(ROUTINE_CATALOGUE, 'home-gym-hiit', levelId, 1, optionId)!;
  const steps = playableSteps(session);
  const clocks: MoveClock[] = steps.map((step) => ({ seconds: step.seconds }));
  const rounds = steps.map((step) => step.roundIndex);
  const seconds = steps.map((step) => step.seconds);
  let state: PlayerState = createPlayer(clocks, session.level.restSeconds);
  const seen: { t: number; index: number; round: string; block: string | null; hardLeft: number | null; segments: string }[] = [];
  let t = 0;
  while (state.phase !== 'done') {
    const progress = roundProgress(state, rounds);
    const blocks = blockProgress(state, rounds, seconds);
    seen.push({ t, index: state.index, round: progress.label, block: blocks?.label ?? null, hardLeft: blocks?.hardLeft ?? null, segments: blocks?.segments.join(',') ?? '' });
    state = (state.phase === 'rest' ? tickRest(state, clocks) : tickMove(state, clocks)).state;
    t += 1;
    if (t > 5_000) throw new Error('never finishes');
  }
  return { steps, seen, total: t, done: state.done.filter(Boolean).length };
}

describe('no-kit 4×4 progress', () => {
  const nokit = run('no-kit');

  it('moves on by itself every 30 s block and finishes all 36 steps in 28 minutes', () => {
    expect(nokit.total).toBe(4 * (240 + 180));
    expect(nokit.done).toBe(36);
    const starts = nokit.seen.filter((row, at) => at === 0 || nokit.seen[at - 1]!.index !== row.index).map((row) => row.t);
    expect(starts.slice(0, 10)).toEqual([0, 30, 60, 90, 120, 150, 180, 210, 240, 420]);
  });

  it('counts rounds 1 to 4, one per hard 4 min and easy 3 min', () => {
    const at = (t: number) => nokit.seen.find((row) => row.t === t)!;
    expect(at(0).round).toBe('Round 1 of 4');
    expect(at(419).round).toBe('Round 1 of 4');
    expect(at(420).round).toBe('Round 2 of 4');
    expect(at(840).round).toBe('Round 3 of 4');
    expect(at(1260).round).toBe('Round 4 of 4');
  });

  it('shows the block, a dash per block, and the time left in the hard interval', () => {
    const at = (t: number) => nokit.seen.find((row) => row.t === t)!;
    expect(at(0)).toMatchObject({ block: 'Block 1 of 8', hardLeft: 240 });
    expect(at(61)).toMatchObject({ block: 'Block 3 of 8', hardLeft: 179, segments: 'done,done,now,ahead,ahead,ahead,ahead,ahead' });
    expect(at(239)).toMatchObject({ block: 'Block 8 of 8', hardLeft: 1 });
    // The easy part has no blocks.
    expect(at(240)).toMatchObject({ block: null, hardLeft: null, round: 'Round 1 of 4' });
    expect(at(420)).toMatchObject({ block: 'Block 1 of 8', hardLeft: 240, round: 'Round 2 of 4' });
    expect(hardLeftLine('2:59')).toBe('2:59 left in this hard interval');
  });
});

describe('spin bike and rower progress', () => {
  for (const optionId of ['spin-bike', 'rower']) {
    it(`${optionId}: moves on by itself, counts 4 rounds, and has no blocks`, () => {
      const result = run(optionId);
      expect(result.total).toBe(4 * (240 + 180));
      expect(result.done).toBe(8);
      expect(result.seen.every((row) => row.block === null)).toBe(true);
      expect(result.seen.find((row) => row.t === 419)!.round).toBe('Round 1 of 4');
      expect(result.seen.find((row) => row.t === 420)!.round).toBe('Round 2 of 4');
      expect(result.seen.find((row) => row.t === 1260)!.round).toBe('Round 4 of 4');
    });
  }
});

describe('Intermediate 12 × 40 s progress', () => {
  const result = run(null, 'intermediate');
  const at = (t: number) => result.seen.find((row) => row.t === t)!;

  it('moves on by itself every 40 s move and 20 s rest, 12 rounds in 11 min 40 s', () => {
    expect(result.total).toBe(12 * 40 + 11 * 20);
    expect(result.done).toBe(12);
  });

  it('counts Round 1 of 12 to Round 12 of 12 and has no blocks', () => {
    expect(at(0).round).toBe('Round 1 of 12');
    expect(at(60).round).toBe('Round 2 of 12');
    expect(at(360).round).toBe('Round 7 of 12');
    expect(at(660).round).toBe('Round 12 of 12');
    expect(result.seen.every((row) => row.block === null)).toBe(true);
  });
});

describe('HIIT player screen', () => {
  const screen = readFileSync('src/features/routines/RoutinePlayer.tsx', 'utf8');

  it('does not repeat the round under the timer', () => {
    expect(screen).toContain("<SetLine move={move} showRound={session.programme.sessionType !== 'hiit'} />");
    expect(screen).toContain('showRound && move.roundCount > 1');
  });

  it('gives the progress row the step times, so it can show blocks and time left', () => {
    expect(screen).toContain('seconds={clocks.map((clock) => clock.seconds)}');
    const row = readFileSync('src/features/routines/MoveProgress.tsx', 'utf8');
    expect(row).toContain('blockProgress(state, rounds, seconds)');
    expect(row).toContain('hardLeftLine(clockText(blocks.hardLeft))');
  });
});
