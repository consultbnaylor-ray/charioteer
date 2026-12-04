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
  /** Key for a transparent looping WebP. The exercise id when the catalogue omits one. */
  animationKey: string;
  defaultReps: number | null;
  defaultSeconds: number | null;
};

export type RoutineMove = {
  exerciseId: string;
  reps: number | null;
  seconds: number | null;
};

export type RoutineDay = {
  day: number;
  moves: readonly RoutineMove[];
};

export type RoutineLevel = {
  id: RoutineLevelId;
  name: string;
  restSeconds: number;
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

export type PlayableMove = {
  exerciseId: string;
  name: string;
  cues: readonly string[];
  animationKey: string;
  reps: number | null;
  seconds: number | null;
};

export type RoutineSession = {
  programme: RoutineProgramme;
  level: RoutineLevel;
  day: RoutineDay;
  moves: readonly PlayableMove[];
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
    const hasReps = Object.prototype.hasOwnProperty.call(record, 'defaultReps');
    const hasSeconds = Object.prototype.hasOwnProperty.call(record, 'defaultSeconds');
    const defaultReps = hasReps ? asCount(record.defaultReps, 100) : null;
    const defaultSeconds = hasSeconds ? asCount(record.defaultSeconds, 300) : null;
    if (hasReps === hasSeconds || (hasReps && defaultReps == null) || (hasSeconds && defaultSeconds == null)) {
      errors.push(`${where}.default`);
    }
    let animationKey = id;
    if (Object.prototype.hasOwnProperty.call(record, 'animation')) {
      animationKey = asId(record.animation);
      if (!animationKey) errors.push(`${where}.animation`);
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
      const restSeconds = typeof level.restSeconds === 'number' && Number.isInteger(level.restSeconds) && level.restSeconds >= 0 && level.restSeconds <= 90
        ? level.restSeconds
        : null;
      if (restSeconds == null) errors.push(`${levelWhere}.restSeconds`);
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
        const moveRows = Array.isArray(dayRecord.moves) ? dayRecord.moves : null;
        if (!moveRows || moveRows.length < 1 || moveRows.length > 8) {
          errors.push(`${dayWhere}.moves`);
          return;
        }
        const moves: RoutineMove[] = [];
        moveRows.forEach((moveRow, moveIndex) => {
          const moveWhere = `${dayWhere}.moves[${moveIndex}]`;
          if (!moveRow || typeof moveRow !== 'object') {
            errors.push(moveWhere);
            return;
          }
          const move = moveRow as Record<string, unknown>;
          const exerciseId = asId(move.exerciseId);
          const exercise = exerciseId ? byId.get(exerciseId) : undefined;
          if (!exerciseId || !exercise) errors.push(`${moveWhere}.exerciseId`);
          const hasReps = Object.prototype.hasOwnProperty.call(move, 'reps');
          const hasSeconds = Object.prototype.hasOwnProperty.call(move, 'seconds');
          if (hasReps && hasSeconds) errors.push(`${moveWhere}.dose`);
          const reps = hasReps ? asCount(move.reps, 100) : null;
          const seconds = hasSeconds ? asCount(move.seconds, 300) : null;
          if ((hasReps && reps == null) || (hasSeconds && seconds == null)) errors.push(`${moveWhere}.dose`);
          if (!exercise) return;
          const resolvedReps = hasReps ? reps : hasSeconds ? null : exercise.defaultReps;
          const resolvedSeconds = hasSeconds ? seconds : hasReps ? null : exercise.defaultSeconds;
          if ((resolvedReps == null) === (resolvedSeconds == null)) {
            errors.push(`${moveWhere}.dose`);
            return;
          }
          moves.push({ exerciseId: exercise.id, reps: resolvedReps, seconds: resolvedSeconds });
        });
        if (dayNumber != null && moves.length === moveRows.length) days.push({ day: dayNumber, moves });
      });
      if (levelId && restSeconds != null && days.length === dayRows.length) {
        levels.push({ id: levelId, name: ROUTINE_LEVEL_NAME[levelId], restSeconds, days });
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

/** Bundled programmes, in catalogue order: Arms, Legs, then Home-gym HIIT. */
export const ROUTINE_CATALOGUE: RoutineCatalogue = parsed.catalogue;

export function doseText(move: { reps: number | null; seconds: number | null }): string {
  if (move.reps != null) return `x${move.reps}`;
  if (move.seconds != null) return `${move.seconds} s`;
  return '';
}

export function spokenCue(name: string, move: { reps: number | null; seconds: number | null }): string {
  if (move.reps != null) return `${name}. ${move.reps} reps.`;
  if (move.seconds != null) return `${name}. ${move.seconds} seconds.`;
  return `${name}.`;
}

export function moveLine(name: string, move: { reps: number | null; seconds: number | null }): string {
  const dose = doseText(move);
  return dose ? `${name} ${dose}` : name;
}

export function daySummary(lines: readonly string[]): string {
  const shown = lines.slice(0, 3).join(' · ');
  return lines.length > 3 ? `${shown} · +${lines.length - 3}` : shown;
}

export function findRoutineSession(
  catalogue: RoutineCatalogue,
  programmeId: string,
  levelId: string,
  dayNumber: number,
): RoutineSession | null {
  const programme = catalogue.programmes.find((item) => item.id === programmeId);
  if (!programme || !isRoutineLevelId(levelId)) return null;
  const level = programme.levels.find((item) => item.id === levelId);
  const day = level?.days.find((item) => item.day === dayNumber);
  if (!level || !day) return null;
  const moves: PlayableMove[] = [];
  for (const move of day.moves) {
    const exercise = catalogue.exercises.find((item) => item.id === move.exerciseId);
    if (!exercise || (move.reps == null) === (move.seconds == null)) return null;
    moves.push({
      exerciseId: exercise.id,
      name: exercise.name,
      cues: exercise.cues,
      animationKey: exercise.animationKey,
      reps: move.reps,
      seconds: move.seconds,
    });
  }
  return { programme, level, day, moves };
}
