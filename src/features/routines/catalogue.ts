import raw from './catalogue.json';

export const ROUTINE_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;

export type RoutineLevelId = (typeof ROUTINE_LEVELS)[number];

export const ROUTINE_LEVEL_NAME: Record<RoutineLevelId, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
};

export type RoutineExercise = {
  id: string;
  name: string;
  cues: readonly string[];
  /** Clip key. The exercise id when the catalogue omits one. */
  animationKey: string;
  defaultReps: number | null;
  defaultSeconds: number | null;
  /** One short line shown on the player under the dose. */
  hint: string | null;
  /** Spoken after the name and the dose, such as a pacing reminder. */
  say: string | null;
};

export type RoutineMove = {
  exerciseId: string;
  sets: number;
  reps: number | null;
  repsMax: number | null;
  /** Set-by-set reps, such as 6, 4, 2. */
  repsEach: readonly number[] | null;
  seconds: number | null;
  holdSeconds: number | null;
  perSide: boolean;
  note: string | null;
};

/** One way to do a day, picked before it starts. Same structure, other moves. */
export type RoutineOption = {
  id: string;
  name: string;
  hint: string;
  moves: readonly RoutineMove[];
};

export type RoutineDay = {
  day: number;
  /** The moves of the first option when the day has options. */
  moves: readonly RoutineMove[];
  /** When set, the player cycles these moves this many times. */
  cycleIntervals: number | null;
  /** Ways to do the day, such as a spin bike, a rower or no kit. Null when there is one way. */
  options: readonly RoutineOption[] | null;
};

export type RoutineLevel = {
  id: RoutineLevelId;
  name: string;
  restSeconds: number;
  restLabel: string;
  schedule: string;
  note: string | null;
  rounds: number;
  days: readonly RoutineDay[];
};

export type RoutineSessionType = 'strength' | 'hiit';

export type RoutineProgramme = {
  id: string;
  name: string;
  blurb: string;
  sessionType: RoutineSessionType;
  levels: readonly RoutineLevel[];
};

export type RoutineCatalogue = {
  exercises: readonly RoutineExercise[];
  programmes: readonly RoutineProgramme[];
};

export type ListedMove = RoutineMove & {
  name: string;
  cues: readonly string[];
  animationKey: string;
  hint: string | null;
  say: string | null;
};

export type PlayableMove = {
  exerciseId: string;
  name: string;
  cues: readonly string[];
  animationKey: string;
  setIndex: number;
  setCount: number;
  roundIndex: number;
  roundCount: number;
  reps: number | null;
  repsMax: number | null;
  seconds: number | null;
  holdSeconds: number | null;
  perSide: boolean;
  note: string | null;
  hint: string | null;
  say: string | null;
};

export type RoutineSession = {
  programme: RoutineProgramme;
  level: RoutineLevel;
  day: RoutineDay;
  /** The option being done, or null for a day with one way to do it. */
  option: RoutineOption | null;
  moves: readonly ListedMove[];
};

export type CatalogueParse = { ok: true; catalogue: RoutineCatalogue } | { ok: false; errors: string[] };

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isRoutineLevelId(value: string): value is RoutineLevelId {
  return (ROUTINE_LEVELS as readonly string[]).includes(value);
}

function asId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const id = value.trim();
  return ID.test(id) ? id : null;
}

function asCount(value: unknown, max: number): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) return null;
  return value;
}

function asText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || text.length > max) return null;
  return text;
}

function owns(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function parseMove(move: Record<string, unknown>, exercise: RoutineExercise, where: string, errors: string[]): RoutineMove | null {
  const hasSeconds = owns(move, 'seconds');
  const repsValue = move.reps;
  const repsIsList = Array.isArray(repsValue);
  const hasReps = owns(move, 'reps') && !repsIsList;
  if (repsIsList && hasSeconds) {
    errors.push(`${where}.dose`);
    return null;
  }
  if (hasReps && hasSeconds) {
    errors.push(`${where}.dose`);
    return null;
  }

  let repsEach: number[] | null = null;
  let reps: number | null = null;
  let repsMax: number | null = null;
  let seconds: number | null = null;

  if (repsIsList) {
    const list = repsValue.flatMap((item) => {
      const count = asCount(item, 100);
      return count == null ? [] : [count];
    });
    if (list.length < 2 || list.length > 6 || list.length !== repsValue.length) {
      errors.push(`${where}.dose`);
      return null;
    }
    repsEach = list;
    reps = list[0] ?? null;
  } else if (hasReps) {
    reps = asCount(repsValue, 100);
    if (reps == null) {
      errors.push(`${where}.dose`);
      return null;
    }
    if (owns(move, 'repsMax')) {
      repsMax = asCount(move.repsMax, 100);
      if (repsMax == null || repsMax <= reps) {
        errors.push(`${where}.dose`);
        return null;
      }
    }
  } else if (hasSeconds) {
    seconds = asCount(move.seconds, 300);
    if (seconds == null) {
      errors.push(`${where}.dose`);
      return null;
    }
  } else if (exercise.defaultReps != null) {
    reps = exercise.defaultReps;
  } else {
    seconds = exercise.defaultSeconds;
  }

  if (reps == null && seconds == null) {
    errors.push(`${where}.dose`);
    return null;
  }

  let sets = 1;
  if (repsEach) {
    sets = repsEach.length;
  } else if (owns(move, 'sets')) {
    const parsed = asCount(move.sets, 6);
    if (parsed == null) {
      errors.push(`${where}.sets`);
      return null;
    }
    sets = parsed;
  }

  let holdSeconds: number | null = null;
  if (owns(move, 'holdSeconds')) {
    if (seconds != null) {
      errors.push(`${where}.holdSeconds`);
      return null;
    }
    holdSeconds = asCount(move.holdSeconds, 30);
    if (holdSeconds == null) {
      errors.push(`${where}.holdSeconds`);
      return null;
    }
  }

  if (owns(move, 'perSide') && typeof move.perSide !== 'boolean') {
    errors.push(`${where}.perSide`);
    return null;
  }
  let note: string | null = null;
  if (owns(move, 'note')) {
    note = asText(move.note, 40);
    if (!note) {
      errors.push(`${where}.note`);
      return null;
    }
  }

  return {
    exerciseId: exercise.id,
    sets,
    reps,
    repsMax,
    repsEach,
    seconds,
    holdSeconds,
    perSide: move.perSide === true,
    note,
  };
}

export function parseRoutineCatalogue(input: unknown): CatalogueParse {
  const errors: string[] = [];
  if (!input || typeof input !== 'object') return { ok: false, errors: ['catalogue'] };
  const root = input as Record<string, unknown>;
  const exerciseRows = Array.isArray(root.exercises) ? root.exercises : null;
  const programmeRows = Array.isArray(root.programmes) ? root.programmes : null;
  if (!exerciseRows) errors.push('exercises');
  if (!programmeRows) errors.push('programmes');
  if (!exerciseRows || !programmeRows) return { ok: false, errors };

  const exercises: RoutineExercise[] = [];
  const seenExercise = new Set<string>();
  exerciseRows.forEach((row, index) => {
    const where = `exercises[${index}]`;
    if (!row || typeof row !== 'object') {
      errors.push(where);
      return;
    }
    const record = row as Record<string, unknown>;
    const id = asId(record.id);
    const name = asText(record.name, 40);
    if (!id) errors.push(`${where}.id`);
    if (id && seenExercise.has(id)) errors.push(`${where}.id duplicate`);
    if (id) seenExercise.add(id);
    if (!name) errors.push(`${where}.name`);
    const cues = Array.isArray(record.cues) ? record.cues : null;
    const cueText = cues?.flatMap((cue) => {
      const text = asText(cue, 90);
      return text ? [text] : [];
    }) ?? [];
    if (!cues || cueText.length < 1 || cueText.length > 4 || cueText.length !== cues.length) errors.push(`${where}.cues`);
    const hasReps = owns(record, 'defaultReps');
    const hasSeconds = owns(record, 'defaultSeconds');
    const defaultReps = hasReps ? asCount(record.defaultReps, 100) : null;
    const defaultSeconds = hasSeconds ? asCount(record.defaultSeconds, 300) : null;
    if (hasReps === hasSeconds || (hasReps && defaultReps == null) || (hasSeconds && defaultSeconds == null)) {
      errors.push(`${where}.default`);
    }
    let animationKey = id;
    if (owns(record, 'animation')) {
      animationKey = asId(record.animation);
      if (!animationKey) errors.push(`${where}.animation`);
    }
    let hint: string | null = null;
    if (owns(record, 'hint')) {
      hint = asText(record.hint, 90);
      if (!hint) errors.push(`${where}.hint`);
    }
    let say: string | null = null;
    if (owns(record, 'say')) {
      say = asText(record.say, 60);
      if (!say) errors.push(`${where}.say`);
    }
    if (!id || !name || !animationKey || cueText.length < 1) return;
    if ((defaultReps == null) === (defaultSeconds == null)) return;
    exercises.push({
      id,
      name,
      cues: cueText,
      animationKey,
      defaultReps,
      defaultSeconds,
      hint,
      say,
    });
  });

  const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  const programmes: RoutineProgramme[] = [];
  const seenProgramme = new Set<string>();
  programmeRows.forEach((row, index) => {
    const where = `programmes[${index}]`;
    if (!row || typeof row !== 'object') {
      errors.push(where);
      return;
    }
    const record = row as Record<string, unknown>;
    const id = asId(record.id);
    const name = asText(record.name, 40);
    const blurb = asText(record.blurb, 80);
    const sessionType = record.sessionType === 'strength' || record.sessionType === 'hiit' ? record.sessionType : null;
    if (!id) errors.push(`${where}.id`);
    if (id && seenProgramme.has(id)) errors.push(`${where}.id duplicate`);
    if (id) seenProgramme.add(id);
    if (!name) errors.push(`${where}.name`);
    if (!blurb) errors.push(`${where}.blurb`);
    if (!sessionType) errors.push(`${where}.sessionType`);
    const levelRows = Array.isArray(record.levels) ? record.levels : null;
    if (!levelRows || levelRows.length < 1) {
      errors.push(`${where}.levels`);
      return;
    }
    const levels: RoutineLevel[] = [];
    const seenLevel = new Set<string>();
    levelRows.forEach((levelRow, levelIndex) => {
      const levelWhere = `${where}.levels[${levelIndex}]`;
      if (!levelRow || typeof levelRow !== 'object') {
        errors.push(levelWhere);
        return;
      }
      const level = levelRow as Record<string, unknown>;
      const levelId = typeof level.id === 'string' && isRoutineLevelId(level.id) ? level.id : null;
      if (!levelId) errors.push(`${levelWhere}.id`);
      if (levelId && seenLevel.has(levelId)) errors.push(`${levelWhere}.id duplicate`);
      if (levelId) seenLevel.add(levelId);
      if (levelId && level.name !== ROUTINE_LEVEL_NAME[levelId]) errors.push(`${levelWhere}.name`);
      const restSeconds = typeof level.restSeconds === 'number' && Number.isInteger(level.restSeconds) && level.restSeconds >= 0 && level.restSeconds <= 180
        ? level.restSeconds
        : null;
      if (restSeconds == null) errors.push(`${levelWhere}.restSeconds`);
      const restLabel = owns(level, 'restLabel') ? asText(level.restLabel, 20) : (restSeconds == null ? null : `${restSeconds} s`);
      if (owns(level, 'restLabel') && !restLabel) errors.push(`${levelWhere}.restLabel`);
      const schedule = asText(level.schedule, 80);
      if (!schedule) errors.push(`${levelWhere}.schedule`);
      const levelNote = owns(level, 'note') ? asText(level.note, 80) : null;
      if (owns(level, 'note') && !levelNote) errors.push(`${levelWhere}.note`);
      const rounds = owns(level, 'rounds') ? asCount(level.rounds, 4) : 1;
      if (rounds == null) errors.push(`${levelWhere}.rounds`);
      const dayRows = Array.isArray(level.days) ? level.days : null;
      if (!dayRows || dayRows.length < 1) {
        errors.push(`${levelWhere}.days`);
        return;
      }
      const days: RoutineDay[] = [];
      dayRows.forEach((dayRow, dayIndex) => {
        const dayWhere = `${levelWhere}.days[${dayIndex}]`;
        if (!dayRow || typeof dayRow !== 'object') {
          errors.push(dayWhere);
          return;
        }
        const dayRecord = dayRow as Record<string, unknown>;
        const dayNumber = asCount(dayRecord.day, 31);
        if (dayNumber !== dayIndex + 1) errors.push(`${dayWhere}.day`);
        const cycleIntervals = owns(dayRecord, 'cycleIntervals') ? asCount(dayRecord.cycleIntervals, 12) : null;
        if (owns(dayRecord, 'cycleIntervals') && cycleIntervals == null) errors.push(`${dayWhere}.cycleIntervals`);
        const parseMoves = (rowsValue: unknown, moveWhere: string, max: number): RoutineMove[] | null => {
          const rows = Array.isArray(rowsValue) ? rowsValue : null;
          if (!rows || rows.length < 1 || rows.length > max) {
            errors.push(`${moveWhere}.moves`);
            return null;
          }
          const list: RoutineMove[] = [];
          rows.forEach((moveRow, moveIndex) => {
            const where2 = `${moveWhere}.moves[${moveIndex}]`;
            if (!moveRow || typeof moveRow !== 'object') {
              errors.push(where2);
              return;
            }
            const move = moveRow as Record<string, unknown>;
            const exerciseId = asId(move.exerciseId);
            const exercise = exerciseId ? byId.get(exerciseId) : undefined;
            if (!exerciseId || !exercise) {
              errors.push(`${where2}.exerciseId`);
              return;
            }
            const parsedMove = parseMove(move, exercise, where2, errors);
            if (parsedMove) list.push(parsedMove);
          });
          return list.length === rows.length ? list : null;
        };
        const hasOptions = owns(dayRecord, 'options');
        let moves: RoutineMove[] | null = null;
        let options: RoutineOption[] | null = null;
        if (hasOptions) {
          const optionRows = Array.isArray(dayRecord.options) ? dayRecord.options : null;
          if (owns(dayRecord, 'moves') || !optionRows || optionRows.length < 2 || optionRows.length > 4) {
            errors.push(`${dayWhere}.options`);
            return;
          }
          const seenOption = new Set<string>();
          const parsedOptions: RoutineOption[] = [];
          optionRows.forEach((optionRow, optionIndex) => {
            const optionWhere = `${dayWhere}.options[${optionIndex}]`;
            if (!optionRow || typeof optionRow !== 'object') {
              errors.push(optionWhere);
              return;
            }
            const optionRecord = optionRow as Record<string, unknown>;
            const optionId = asId(optionRecord.id);
            const optionName = asText(optionRecord.name, 20);
            const optionHint = asText(optionRecord.hint, 90);
            if (!optionId || seenOption.has(optionId)) errors.push(`${optionWhere}.id`);
            if (optionId) seenOption.add(optionId);
            if (!optionName) errors.push(`${optionWhere}.name`);
            if (!optionHint) errors.push(`${optionWhere}.hint`);
            const optionMoves = parseMoves(optionRecord.moves, optionWhere, cycleIntervals ? 6 : 10);
            if (optionId && optionName && optionHint && optionMoves) {
              parsedOptions.push({ id: optionId, name: optionName, hint: optionHint, moves: optionMoves });
            }
          });
          if (parsedOptions.length !== optionRows.length) return;
          options = parsedOptions;
          moves = [...parsedOptions[0]!.moves];
        } else {
          moves = parseMoves(dayRecord.moves, dayWhere, cycleIntervals ? 6 : 8);
          if (!moves) return;
        }
        if (dayNumber != null && (cycleIntervals != null || !owns(dayRecord, 'cycleIntervals'))) {
          days.push({ day: dayNumber, moves, cycleIntervals, options });
        }
      });
      if (levelId && restSeconds != null && restLabel && schedule && rounds != null && days.length === dayRows.length) {
        levels.push({
          id: levelId,
          name: ROUTINE_LEVEL_NAME[levelId],
          restSeconds,
          restLabel,
          schedule,
          note: levelNote,
          rounds,
          days,
        });
      }
    });
    if (id && name && blurb && sessionType && levels.length === levelRows.length) {
      programmes.push({ id, name, blurb, sessionType, levels });
    }
  });

  if (errors.length) return { ok: false, errors };
  return { ok: true, catalogue: { exercises, programmes } };
}

const parsed = parseRoutineCatalogue(raw);
if (!parsed.ok) throw new Error(parsed.errors.join('\n'));

/** Bundled programmes: Arms, Legs, Home-gym HIIT, then Build arm muscle, Core, Chest and shoulders. */
export const ROUTINE_CATALOGUE: RoutineCatalogue = parsed.catalogue;

/** 20 s, 4 min, 1 min 30 s. For lists. */
export function secondsText(total: number): string {
  if (total < 60) return `${total} s`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

/** The countdown on screen: 45 s under a minute, then 4:00. */
export function clockText(total: number): string {
  if (total < 60) return `${total} s`;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** What Zagan says for a time: 20 seconds, 1 minute, 4 minutes, or 90 seconds. */
export function spokenSeconds(total: number): string {
  if (total >= 60 && total % 60 === 0) {
    const minutes = total / 60;
    return minutes === 1 ? '1 minute' : `${minutes} minutes`;
  }
  return `${total} seconds`;
}

export function doseText(move: Pick<RoutineMove, 'sets' | 'reps' | 'repsMax' | 'repsEach' | 'seconds' | 'holdSeconds' | 'perSide'>): string {
  if (move.repsEach && move.repsEach.length > 0) {
    const pyramid = move.repsEach.join('-');
    return move.holdSeconds ? `${pyramid} · hold ${move.holdSeconds} s` : pyramid;
  }
  if (move.seconds != null) {
    const time = secondsText(move.seconds);
    const lead = move.sets > 1 ? `${move.sets} × ` : '';
    return move.perSide ? `${lead}${time} each side` : `${lead}${time}`;
  }
  if (move.reps == null) return '';
  const body = move.repsMax ? `${move.reps}–${move.repsMax}` : (move.sets > 1 ? String(move.reps) : `x${move.reps}`);
  const withSets = move.sets > 1 ? `${move.sets} × ${body}` : body;
  const side = move.perSide ? ' each side' : '';
  const hold = move.holdSeconds ? ` · hold ${move.holdSeconds} s` : '';
  return `${withSets}${side}${hold}`;
}

/** The big figure for the set on screen. */
export function stepDose(step: Pick<PlayableMove, 'reps' | 'repsMax' | 'seconds' | 'perSide'>): string {
  if (step.seconds != null) return secondsText(step.seconds);
  if (step.reps != null && step.repsMax) return `${step.reps}–${step.repsMax}`;
  if (step.reps != null) return `x${step.reps}`;
  return '';
}

export function spokenCue(step: Pick<PlayableMove, 'name' | 'reps' | 'repsMax' | 'seconds' | 'holdSeconds' | 'perSide' | 'setIndex' | 'setCount'> & { say?: string | null }): string {
  const set = step.setCount > 1 ? ` Set ${step.setIndex + 1} of ${step.setCount}.` : '';
  if (step.seconds != null) {
    const side = step.perSide ? ' each side' : '';
    const say = step.say ? ` ${step.say}` : '';
    return `${step.name}.${set} ${spokenSeconds(step.seconds)}${side}.${say}`;
  }
  if (step.reps != null && step.repsMax) return `${step.name}.${set} ${step.reps} to ${step.repsMax} reps.`;
  if (step.reps != null) {
    const hold = step.holdSeconds ? ` Hold ${step.holdSeconds} seconds.` : '';
    return `${step.name}.${set} ${step.reps} reps.${hold}`;
  }
  return `${step.name}.`;
}

export function moveLine(name: string, move: RoutineMove): string {
  const dose = doseText(move);
  return dose ? `${name} ${dose}` : name;
}

export function daySummary(lines: readonly string[]): string {
  const shown = lines.slice(0, 3).join(' · ');
  return lines.length > 3 ? `${shown} · +${lines.length - 3}` : shown;
}

function asListed(move: RoutineMove, exercise: RoutineExercise): ListedMove {
  return {
    ...move,
    name: exercise.name,
    cues: exercise.cues,
    animationKey: exercise.animationKey,
    hint: exercise.hint,
    say: exercise.say,
  };
}

function stepsForMove(move: ListedMove, roundIndex: number, roundCount: number): PlayableMove[] {
  const count = move.repsEach?.length ?? move.sets;
  const repsFor = (setIndex: number) => (move.repsEach ? move.repsEach[setIndex] ?? null : move.reps);
  return Array.from({ length: count }, (_, setIndex) => ({
    exerciseId: move.exerciseId,
    name: move.name,
    cues: move.cues,
    animationKey: move.animationKey,
    setIndex,
    setCount: count,
    roundIndex,
    roundCount,
    reps: move.seconds != null ? null : repsFor(setIndex),
    repsMax: move.repsEach ? null : move.repsMax,
    seconds: move.seconds,
    holdSeconds: move.holdSeconds,
    perSide: move.perSide,
    note: move.note,
    hint: move.hint,
    say: move.say,
  }));
}

/** One player step per set. A strength day takes its sets in rounds (see setRounds); a circuit repeats its moves for each round; a HIIT day cycles its moves. */
export function playableSteps(session: Pick<RoutineSession, 'level' | 'day' | 'moves'>): PlayableMove[] {
  const cycle = session.day.cycleIntervals;
  if (cycle) {
    // Every interval is a round: "Round 3 of 8".
    return Array.from({ length: cycle }, (_, index) => session.moves[index % session.moves.length])
      .flatMap((move, index) => (move ? stepsForMove(move, index, cycle) : []));
  }
  const sequence = [...session.moves];
  const rounds = session.level.rounds;
  // A circuit (more than one round) already goes round its moves, so it keeps its order, pyramids and all.
  if (rounds > 1) {
    return Array.from({ length: rounds }, (_, roundIndex) => sequence.flatMap((move) => stepsForMove(move, roundIndex, rounds))).flat();
  }
  return setRounds(sequence.map((move) => stepsForMove(move, 0, 1)));
}

/**
 * Sets in rounds, the way you would do them in the gym to give each muscle a break: set 1 of every move, then set 2
 * of every move, and so on until every set is done. A move with fewer sets drops out once its sets are done. A
 * one-set move at the end of the list (a finisher such as a timed plank) stays at the very end.
 * `perMove` is each move's own sets, in list order.
 */
/**
 * The set round (0-based) of each step on a strength day taken in set rounds, for the "Round N of M" label and cue.
 * Null for HIIT, circuits, and days where every move has one set. A finisher after the last round stays in that round.
 */
export function setRoundOfSteps(
  session: Pick<RoutineSession, 'level' | 'day'> & { programme: Pick<RoutineProgramme, 'sessionType'> },
  steps: readonly Pick<PlayableMove, 'setIndex' | 'setCount'>[],
): number[] | null {
  if (session.programme.sessionType === 'hiit' || session.level.rounds > 1 || session.day.cycleIntervals) return null;
  if (Math.max(0, ...steps.map((step) => step.setCount)) <= 1) return null;
  let high = 0;
  return steps.map((step) => (high = Math.max(high, step.setIndex)));
}

export function setRounds<T>(perMove: readonly (readonly T[])[]): T[] {
  let tail = perMove.length;
  const most = Math.max(0, ...perMove.map((sets) => sets.length));
  if (most > 1) while (tail > 0 && (perMove[tail - 1]?.length ?? 0) <= 1) tail -= 1;
  const body = perMove.slice(0, tail);
  const out: T[] = [];
  for (let set = 0; set < most; set += 1) {
    for (const sets of body) {
      const step = sets[set];
      if (step !== undefined) out.push(step);
    }
  }
  for (const sets of perMove.slice(tail)) out.push(...sets);
  return out;
}

export function findRoutineSession(
  catalogue: RoutineCatalogue,
  programmeId: string,
  levelId: string,
  dayNumber: number,
  optionId?: string | null,
): RoutineSession | null {
  const programme = catalogue.programmes.find((item) => item.id === programmeId);
  if (!programme || !isRoutineLevelId(levelId)) return null;
  const level = programme.levels.find((item) => item.id === levelId);
  const day = level?.days.find((item) => item.day === dayNumber);
  if (!level || !day) return null;
  // A day with options plays the one asked for, and the first when none or an unknown one is asked for.
  const option = day.options ? (day.options.find((item) => item.id === optionId) ?? day.options[0] ?? null) : null;
  const moves: ListedMove[] = [];
  for (const move of option ? option.moves : day.moves) {
    const exercise = catalogue.exercises.find((item) => item.id === move.exerciseId);
    if (!exercise) return null;
    moves.push(asListed(move, exercise));
  }
  return { programme, level, day, option, moves };
}
