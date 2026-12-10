export type MoveClock = {
  seconds: number | null;
};

export type PlayerPhase = 'move' | 'rest' | 'done';

export type PlayerState = {
  phase: PlayerPhase;
  index: number;
  restSeconds: number;
  restLeft: number;
  /** Seconds left on a timed move. Null for a rep move. */
  secondsLeft: number | null;
  /** True when that move was marked done by the tick or by its countdown ending. */
  done: readonly boolean[];
};

export type PlayerEvent = 'none' | 'advanced' | 'finished';

export type PlayerStep = {
  state: PlayerState;
  event: PlayerEvent;
};

export type ProgressSegment = 'done' | 'now' | 'ahead';

function restGap(restSeconds: number): number {
  if (!Number.isFinite(restSeconds) || restSeconds <= 0) return 0;
  return Math.round(restSeconds);
}

function atMove(state: PlayerState, index: number, moves: readonly MoveClock[], done: readonly boolean[]): PlayerState {
  return {
    ...state,
    phase: 'move',
    index,
    done,
    restLeft: state.restSeconds,
    secondsLeft: moves[index]?.seconds ?? null,
  };
}

export function createPlayer(moves: readonly MoveClock[], restSeconds: number): PlayerState {
  const rest = restGap(restSeconds);
  if (moves.length === 0) {
    return { phase: 'done', index: 0, restSeconds: rest, restLeft: rest, secondsLeft: null, done: [] };
  }
  return {
    phase: 'move',
    index: 0,
    restSeconds: rest,
    restLeft: rest,
    secondsLeft: moves[0]?.seconds ?? null,
    done: moves.map(() => false),
  };
}

function leaveMove(state: PlayerState, moves: readonly MoveClock[], done: readonly boolean[], event: PlayerEvent): PlayerStep {
  const next = state.index + 1;
  if (next >= done.length) {
    return { state: { ...state, phase: 'done', done, secondsLeft: null }, event: 'finished' };
  }
  if (state.restSeconds > 0 && event === 'advanced') {
    return {
      state: { ...state, phase: 'rest', done, restLeft: state.restSeconds, secondsLeft: null },
      event,
    };
  }
  return { state: atMove(state, next, moves, done), event };
}

/** Done tick. The last move finishes. Otherwise a rest starts, unless rest is 0. */
export function advance(state: PlayerState, moves: readonly MoveClock[]): PlayerStep {
  if (state.phase !== 'move') return { state, event: 'none' };
  const done = state.done.map((flag, index) => index === state.index || flag);
  return leaveMove(state, moves, done, 'advanced');
}

/** Skip this move. It is not counted, and rest is not inserted. */
export function skip(state: PlayerState, moves: readonly MoveClock[]): PlayerStep {
  if (state.phase !== 'move') return { state, event: 'none' };
  const next = state.index + 1;
  if (next >= state.done.length) return { state: { ...state, phase: 'done', secondsLeft: null }, event: 'finished' };
  return { state: atMove(state, next, moves, state.done), event: 'none' };
}

/** Skipping a move asks first, because a skipped set stays grey and is not counted. Skipping rest never asks. */
export function skipNeedsConfirm(state: PlayerState): boolean {
  return state.phase === 'move';
}

/**
 * Skip after the user confirms. If the timer has already moved on while the question was showing
 * (a timed set finished, or rest began), nothing happens, so the wrong move is never skipped.
 */
export function skipAfterConfirm(askedAt: number, state: PlayerState, moves: readonly MoveClock[]): PlayerStep {
  if (state.phase !== 'move' || state.index !== askedAt) return { state, event: 'none' };
  return skip(state, moves);
}

/** From rest, return to the move just ticked and clear that tick. From a move, go to the previous one. */
export function back(state: PlayerState, moves: readonly MoveClock[]): PlayerStep {
  if (state.phase === 'done') return { state, event: 'none' };
  if (state.phase === 'rest') {
    const done = state.done.map((flag, index) => (index === state.index ? false : flag));
    return { state: atMove(state, state.index, moves, done), event: 'none' };
  }
  if (state.index <= 0) return { state, event: 'none' };
  return { state: atMove(state, state.index - 1, moves, state.done), event: 'none' };
}

/** Leave rest and start the next move. */
export function skipRest(state: PlayerState, moves: readonly MoveClock[]): PlayerStep {
  if (state.phase !== 'rest') return { state, event: 'none' };
  const next = state.index + 1;
  if (next >= state.done.length) return { state: { ...state, phase: 'done', secondsLeft: null }, event: 'finished' };
  return { state: atMove(state, next, moves, state.done), event: 'none' };
}

/** One second of rest. At zero, the next move starts. */
export function tickRest(state: PlayerState, moves: readonly MoveClock[]): PlayerStep {
  if (state.phase !== 'rest') return { state, event: 'none' };
  if (state.restLeft > 1) return { state: { ...state, restLeft: state.restLeft - 1 }, event: 'none' };
  return skipRest(state, moves);
}

/** One second of a timed set. At zero, the move is marked done. */
export function tickMove(state: PlayerState, moves: readonly MoveClock[]): PlayerStep {
  if (state.phase !== 'move' || state.secondsLeft == null) return { state, event: 'none' };
  if (state.secondsLeft > 1) return { state: { ...state, secondsLeft: state.secondsLeft - 1 }, event: 'none' };
  return advance(state, moves);
}

/** Stop the session. The move on screen is not marked done. */
export function endEarly(state: PlayerState): PlayerStep {
  if (state.phase === 'done') return { state, event: 'none' };
  return { state: { ...state, phase: 'done', secondsLeft: null }, event: 'finished' };
}

export function completedCount(state: PlayerState): number {
  return state.done.filter(Boolean).length;
}

export function progressSegments(state: PlayerState): ProgressSegment[] {
  return state.done.map((finished, index) => {
    if (state.phase === 'done' || finished) return 'done';
    if (state.phase === 'move' && index === state.index) return 'now';
    return 'ahead';
  });
}

export function progressLabel(state: PlayerState): string {
  const total = state.done.length;
  if (state.phase === 'done') return `${completedCount(state)} of ${total} done`;
  return `Move ${state.index + 1} of ${total}`;
}

export type MoveGroup = {
  name: string;
  /** First step of this move. */
  start: number;
  count: number;
  /** Every step (set) of this move, in order. With sets in rounds they are not next to each other. */
  steps: number[];
};

/** Steps that share a name are one move, and each step is a set. Moves are in the order they first come up. */
export function moveGroups(names: readonly string[]): MoveGroup[] {
  const groups: MoveGroup[] = [];
  const byName = new Map<string, MoveGroup>();
  names.forEach((name, index) => {
    const known = byName.get(name);
    if (known) {
      known.count += 1;
      known.steps.push(index);
      return;
    }
    const group = { name, start: index, count: 1, steps: [index] };
    byName.set(name, group);
    groups.push(group);
  });
  return groups;
}

export type ProgressFocus = {
  groups: readonly MoveGroup[];
  groupIndex: number;
  /** Which set inside the focused move is current, starting at 0. */
  setInGroup: number;
  /** Rest is about to start this move, so the label carries a Next marker. */
  nextMarker: boolean;
};

export function progressFocus(state: PlayerState, names: readonly string[]): ProgressFocus {
  const groups = moveGroups(names);
  const last = Math.max(0, names.length - 1);
  const cursor = state.phase === 'done'
    ? names.length
    : state.phase === 'rest'
      ? Math.min(state.index + 1, last)
      : Math.min(state.index, last);
  const found = groups.findIndex((group) => group.steps.includes(cursor));
  const groupIndex = found >= 0 ? found : 0;
  const group = groups[groupIndex];
  const at = group ? group.steps.indexOf(cursor) : -1;
  return {
    groups,
    groupIndex,
    setInGroup: group && at >= 0 ? at : 0,
    nextMarker: state.phase === 'rest' && group != null && !group.steps.includes(state.index),
  };
}

/** What the progress row says. Move numbers count moves, not sets. Next names the next different move to come. */
export function progressAnnouncement(state: PlayerState, names: readonly string[]): string {
  if (state.phase === 'done') return progressLabel(state);
  const focus = progressFocus(state, names);
  const group = focus.groups[focus.groupIndex];
  if (!group) return progressLabel(state);
  const set = Math.min(group.count, focus.setInGroup + 1);
  const body = `Move ${focus.groupIndex + 1} of ${focus.groups.length}, ${group.name}, set ${set} of ${group.count}`;
  if (focus.nextMarker) return `Next: ${group.name}. ${body}.`;
  const cursor = group.steps[focus.setInGroup] ?? group.start;
  const next = names.slice(cursor + 1).find((name) => name !== group.name);
  return next ? `${body}. Next: ${next}` : `${body}.`;
}

export function formatElapsed(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes <= 0) return `${rest} s`;
  if (rest === 0) return `${minutes} min`;
  return `${minutes} min ${rest} s`;
}

export type RoundProgress = {
  /** One segment per round. */
  segments: ProgressSegment[];
  /** 0-based round on screen. During rest, the round that is coming. */
  round: number;
  total: number;
  /** Rest is on, so the label says which round is next. */
  resting: boolean;
  label: string;
};

/** Progress by round, for HIIT. `rounds` is the round of each step, in order. */
export function roundProgress(state: PlayerState, rounds: readonly number[]): RoundProgress {
  const total = rounds.length ? Math.max(...rounds) + 1 : 0;
  const segments: ProgressSegment[] = Array.from({ length: total }, (_, round) => {
    const own = rounds.flatMap((value, index) => (value === round ? [index] : []));
    if (own.length > 0 && own.every((index) => state.done[index])) return 'done';
    if (state.phase === 'move' && rounds[state.index] === round) return 'now';
    return 'ahead';
  });
  const resting = state.phase === 'rest';
  const cursor = resting ? Math.min(state.index + 1, rounds.length - 1) : Math.min(state.index, rounds.length - 1);
  const round = Math.max(0, rounds[cursor] ?? 0);
  const finished = segments.filter((segment) => segment === 'done').length;
  const label = state.phase === 'done'
    ? `${finished} of ${total} rounds done`
    : resting
      ? `Next: round ${round + 1} of ${total}`
      : `Round ${round + 1} of ${total}`;
  return { segments, round, total, resting, label };
}

export type BlockProgress = {
  /** 0-based block on screen inside the hard interval. */
  block: number;
  count: number;
  /** One segment per block of this hard interval. */
  segments: ProgressSegment[];
  /** Seconds left in the whole hard interval: this block and the blocks after it. */
  hardLeft: number;
  label: string;
};

/**
 * A HIIT round made of short blocks then one easy part, such as the no-kit 4×4:
 * eight 30 s blocks of burpees and jump squats, then 3 min marching.
 * Null when the round is a single hard part (spin bike, rower), when resting, on the easy part, or when done.
 * `rounds` and `seconds` are per step, in order.
 */
export function blockProgress(
  state: PlayerState,
  rounds: readonly number[],
  seconds: readonly (number | null)[],
): BlockProgress | null {
  if (state.phase !== 'move') return null;
  const round = rounds[state.index];
  if (round == null) return null;
  const own = rounds.flatMap((value, index) => (value === round ? [index] : []));
  // A round of one hard part and one easy part has no blocks. The last step of the round is the easy part.
  if (own.length <= 2) return null;
  const blocks = own.slice(0, -1);
  const block = blocks.indexOf(state.index);
  if (block < 0) return null;
  const after = blocks.slice(block + 1).reduce((sum, index) => sum + (seconds[index] ?? 0), 0);
  const hardLeft = (state.secondsLeft ?? seconds[state.index] ?? 0) + after;
  const segments: ProgressSegment[] = blocks.map((index, at) => {
    if (at === block) return 'now';
    return state.done[index] || at < block ? 'done' : 'ahead';
  });
  return { block, count: blocks.length, segments, hardLeft, label: `Block ${block + 1} of ${blocks.length}` };
}
