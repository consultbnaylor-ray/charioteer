import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  advance,
  back,
  completedCount,
  createPlayer,
  DONE_TAP_GUARD_MS,
  doneTapAllowed,
  endEarly,
  endRest,
  formatElapsed,
  moveGroups,
  progressAnnouncement,
  progressFocus,
  progressLabel,
  progressSegments,
  roundProgress,
  skip,
  skipRest,
  tickMove,
  tickRest,
  type MoveClock,
  type PlayerState,
  type PlayerStep,
} from './player';

const moves: readonly MoveClock[] = [
  { seconds: null },
  { seconds: 20 },
  { seconds: null },
];

function restThenNext(state: PlayerState): PlayerState {
  let step: PlayerStep = { state, event: 'none' };
  for (let i = 0; i < state.restSeconds; i += 1) step = tickRest(step.state, moves);
  return step.state;
}

describe('routine player', () => {
  it('advances into rest, then the next move, and finishes on the last tick', () => {
    const start = createPlayer(moves, 20);
    expect(start).toMatchObject({ phase: 'move', index: 0, secondsLeft: null });
    expect(progressSegments(start)).toEqual(['now', 'ahead', 'ahead']);
    expect(progressLabel(start)).toBe('Move 1 of 3');

    const rested = advance(start, moves);
    expect(rested.event).toBe('advanced');
    expect(rested.state).toMatchObject({ phase: 'rest', index: 0, restLeft: 20 });
    expect(completedCount(rested.state)).toBe(1);
    expect(progressSegments(rested.state)).toEqual(['done', 'ahead', 'ahead']);

    const held = tickRest(rested.state, moves);
    expect(held.state.restLeft).toBe(19);
    expect(held.state.phase).toBe('rest');

    const next = restThenNext(rested.state);
    expect(next).toMatchObject({ phase: 'move', index: 1, secondsLeft: 20 });
    expect(progressSegments(next)).toEqual(['done', 'now', 'ahead']);

    let timed = next;
    for (let i = 0; i < 19; i += 1) timed = tickMove(timed, moves).state;
    expect(timed.secondsLeft).toBe(1);
    const afterTimer = tickMove(timed, moves);
    expect(afterTimer.event).toBe('advanced');
    expect(afterTimer.state.phase).toBe('rest');
    expect(completedCount(afterTimer.state)).toBe(2);

    const last = skipRest(afterTimer.state, moves);
    expect(last.state).toMatchObject({ phase: 'move', index: 2, secondsLeft: null });
    const finished = advance(last.state, moves);
    expect(finished.event).toBe('finished');
    expect(finished.state.phase).toBe('done');
    expect(completedCount(finished.state)).toBe(3);
    expect(progressLabel(finished.state)).toBe('3 of 3 done');
    expect(advance(finished.state, moves).event).toBe('none');
  });

  it('skips a move without rest or a tick, and skip rest leaves the countdown', () => {
    const start = createPlayer(moves, 20);
    const skipped = skip(start, moves);
    expect(skipped.event).toBe('none');
    expect(skipped.state).toMatchObject({ phase: 'move', index: 1, secondsLeft: 20 });
    expect(completedCount(skipped.state)).toBe(0);
    expect(skipped.state.phase).not.toBe('rest');

    const rested = advance(skipped.state, moves);
    expect(rested.state.phase).toBe('rest');
    const jumped = skipRest(rested.state, moves);
    expect(jumped.state).toMatchObject({ phase: 'move', index: 2 });
    expect(completedCount(jumped.state)).toBe(1);

    const ended = skip(createPlayer([moves[2]!], 20), [moves[2]!]);
    expect(ended.event).toBe('finished');
    expect(completedCount(ended.state)).toBe(0);
  });

  it('ending a rest early with Done never changes a set already done', () => {
    // Done a set, rest starts, Done on the rest: the set is still done.
    const start = createPlayer(moves, 30);
    const rested = advance(start, moves);
    expect(rested.state).toMatchObject({ phase: 'rest', index: 0 });
    expect(progressSegments(rested.state)[0]).toBe('done');
    const ended = endRest(rested.state, moves);
    expect(ended.state).toMatchObject({ phase: 'move', index: 1 });
    expect(ended.state.done).toEqual([true, false, false]);
    expect(progressSegments(ended.state)).toEqual(['done', 'now', 'ahead']);

    // Part-way through the rest makes no difference.
    const partWay = tickRest(rested.state, moves).state;
    expect(endRest(partWay, moves).state.done).toEqual([true, false, false]);
  });

  it('keeps every finished set done when the last set of a move is followed by rest and the next move', () => {
    // Sets in rounds: Calf raises set 1, Squats set 1, Calf raises set 2 (its last), Squats set 2.
    const names = ['Single-leg calf raises', 'Squats', 'Single-leg calf raises', 'Squats'];
    const clocks = names.map(() => ({ seconds: null }));
    let state = createPlayer(clocks, 45);
    for (let set = 0; set < 3; set += 1) {
      state = advance(state, clocks).state;
      expect(state.phase).toBe('rest');
      state = endRest(state, clocks).state;
    }
    expect(state).toMatchObject({ phase: 'move', index: 3 });
    expect(state.done).toEqual([true, true, true, false]);
    expect(progressSegments(state)).toEqual(['done', 'done', 'done', 'now']);
    const calf = moveGroups(names)[0]!;
    expect(calf.steps.map((step) => progressSegments(state)[step])).toEqual(['done', 'done']);

    // HIIT rounds read the same done flags: the first two rounds stay done after ending the rest early.
    const rounds = [0, 0, 1, 1];
    expect(roundProgress(state, rounds).segments).toEqual(['done', 'now']);
    expect(roundProgress(endRest(advance(state, clocks).state, clocks).state, rounds).segments).toEqual(['done', 'done']);
  });

  it('ignores a Done tap straight after the screen changes between move and rest', () => {
    expect(doneTapAllowed(1_000, 1_000 + DONE_TAP_GUARD_MS - 1)).toBe(false);
    expect(doneTapAllowed(1_000, 1_000 + DONE_TAP_GUARD_MS)).toBe(true);
    expect(doneTapAllowed(0, Date.now())).toBe(true);
  });

  it('goes back from rest onto the same move, and from a later move to the previous one', () => {
    const start = createPlayer(moves, 20);
    expect(back(start, moves).state).toBe(start);

    const rested = advance(start, moves).state;
    const undone = back(rested, moves);
    expect(undone.state).toMatchObject({ phase: 'move', index: 0, secondsLeft: null });
    expect(completedCount(undone.state)).toBe(0);

    const second = skip(start, moves).state;
    const first = back(second, moves);
    expect(first.state).toMatchObject({ phase: 'move', index: 0 });
  });

  it('starts the next move immediately when rest is 0, and an empty list is already done', () => {
    const start = createPlayer(moves, 0);
    const next = advance(start, moves);
    expect(next.event).toBe('advanced');
    expect(next.state).toMatchObject({ phase: 'move', index: 1, secondsLeft: 20 });
    expect(createPlayer([], 20).phase).toBe('done');
    const early = endEarly(start);
    expect(early.event).toBe('finished');
    expect(completedCount(early.state)).toBe(0);
    expect(formatElapsed(75)).toBe('1 min 15 s');
    expect(formatElapsed(20)).toBe('20 s');
    expect(formatElapsed(120)).toBe('2 min');
  });

  it('uses the image, the wake lock, haptics, and speech on the player', () => {
    const screen = readFileSync('src/features/routines/RoutinePlayer.tsx', 'utf8');
    expect(screen).toContain("from 'expo-video'");
    expect(screen).toContain('clip.loop = !still');
    expect(screen).toContain('clip.muted = true');
    expect(screen).toContain("pose={resting ? 'rest' : 'move'}");
    expect(screen).toContain('playToEnd');
    expect(screen).toContain("state === 'active'");
    expect(screen).toContain('useReduceMotion');
    expect(screen).toContain('<LoopingClip source={REST_LOOP}');
    expect(screen).toContain('{text}');
    expect(screen).toContain("? hiitRestLine(session.level.restSeconds) : REST_LOOP_TEXT");
    expect(readFileSync('src/features/routines/formLoops.ts', 'utf8')).toContain("REST_LOOP_TEXT = 'Rest for a minute'");
    expect(readFileSync('src/features/routines/formLoops.ts', 'utf8')).toContain('rest-shake.small.mp4');
    expect(screen).toContain('nativeControls={false}');
    expect(screen).toContain('expo-keep-awake');
    expect(screen).toContain('expo-haptics');
    expect(screen).toContain('expo-speech');
    expect(screen).toContain('playRoutineCue');
    expect(screen).toContain('MoveProgress');
    expect(screen).toContain('StepList');
    expect(screen).toContain('Nothing is recorded.');
    expect(screen).not.toContain('Skip rest');
    expect(screen).toContain('<DoneTick hint="Ends the rest and starts the next move." onPress={doneOnRest} />');
    expect(screen).toContain('<DoneTick onPress={doneOnMove} />');
    // On rest, Back stays in the left half so a tap where Skip sits on a move cannot land on it.
    expect(screen).toMatch(/onPress=\{doneOnRest\} \/>[\s\S]*?<View style=\{\{ flex: 1 \}\}>\s*<Button label="Back"[\s\S]*?<View style=\{\{ flex: 1 \}\} \/>/);
    expect(screen).toContain('More info');
    expect(screen).not.toContain('Form loop not on this build.');
    expect(screen).not.toContain('DrawnMove');
    expect(screen).not.toContain('FormFigure');
    expect(screen).toContain('WARM_UP_TITLE');
    expect(screen).toContain('COOL_DOWN_TITLE');
  });

  it('groups the progress row by move and names what is next', () => {
    const names = ['Squats', 'Squats', 'Squats', 'Lunges', 'Lunges', 'Press'];
    expect(moveGroups(names).map((group) => group.name)).toEqual(['Squats', 'Lunges', 'Press']);
    const during: PlayerState = {
      phase: 'move',
      index: 3,
      restSeconds: 30,
      restLeft: 30,
      secondsLeft: null,
      done: [true, true, true, false, false, false],
    };
    expect(progressAnnouncement(during, names)).toBe('Move 2 of 3, Lunges, set 1 of 2. Next: Press');
    const resting: PlayerState = { ...during, phase: 'rest', index: 2 };
    expect(progressFocus(resting, names).nextMarker).toBe(true);
    expect(progressAnnouncement(resting, names)).toBe('Next: Lunges. Move 2 of 3, Lunges, set 1 of 2.');
  });

  it('follows sets taken in rounds: a move is one group across the rounds, and its dashes fill set by set', () => {
    const names = ['Curls', 'Dips', 'Press', 'Curls', 'Dips', 'Press', 'Curls'];
    const groups = moveGroups(names);
    expect(groups.map((group) => [group.name, group.steps])).toEqual([['Curls', [0, 3, 6]], ['Dips', [1, 4]], ['Press', [2, 5]]]);
    const moves = names.map(() => ({ seconds: null }));
    let state = createPlayer(moves, 0);
    state = advance(state, moves).state; // Curls set 1 done
    expect(progressFocus(state, names)).toMatchObject({ groupIndex: 1, setInGroup: 0 });
    expect(progressAnnouncement(state, names)).toBe('Move 2 of 3, Dips, set 1 of 2. Next: Press');
    state = advance(state, moves).state; // Dips set 1 done
    state = skip(state, moves).state; // Press set 1 skipped: only that set
    expect(progressFocus(state, names)).toMatchObject({ groupIndex: 0, setInGroup: 1 });
    expect(progressSegments(state)).toEqual(['done', 'done', 'ahead', 'now', 'ahead', 'ahead', 'ahead']);
    state = back(state, moves).state; // back to Press set 1
    expect(progressFocus(state, names)).toMatchObject({ groupIndex: 2, setInGroup: 0 });
    for (let i = 0; i < 5; i += 1) state = advance(state, moves).state;
    expect(state.phase).toBe('done');
    expect(completedCount(state)).toBe(7);

    // With rest: Done on Curls set 2 rests, and the row marks Dips as next.
    const resting: PlayerState = { phase: 'rest', index: 3, restSeconds: 60, restLeft: 60, secondsLeft: null, done: [true, true, true, true, false, false, false] };
    expect(progressFocus(resting, names)).toMatchObject({ groupIndex: 1, setInGroup: 1, nextMarker: true });
    // The last set of a move with more sets than the others: nothing different is next.
    const last: PlayerState = { ...resting, phase: 'move', index: 6, done: [true, true, true, true, true, true, false] };
    expect(progressAnnouncement(last, names)).toBe('Move 1 of 3, Curls, set 3 of 3.');
  });

  it('keeps a finished set filled when the rounds move on to the next move', () => {
    const names = ['Curls', 'Dips', 'Curls', 'Dips'];
    const moves = names.map(() => ({ seconds: null }));
    const state = advance(createPlayer(moves, 0), moves).state; // Curls set 1 done, now on Dips
    expect(progressFocus(state, names)).toMatchObject({ groupIndex: 1 });
    expect(progressSegments(state)).toEqual(['done', 'now', 'ahead', 'ahead']);
    const row = readFileSync('src/features/routines/MoveProgress.tsx', 'utf8');
    // The dash colour depends only on the set, not on whether its move is on screen.
    expect(row).toContain("if (dash === 'ahead') return line;");
    expect(row).toContain('dashColor(dash, theme.colors.ink, theme.colors.line)');
    expect(row).not.toContain('upcoming');
  });
});
