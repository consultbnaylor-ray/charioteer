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

export function formatElapsed(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes <= 0) return `${rest} s`;
  if (rest === 0) return `${minutes} min`;
  return `${minutes} min ${rest} s`;
}
