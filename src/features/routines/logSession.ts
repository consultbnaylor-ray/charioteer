import { PLANNED_MAX_MINUTES, PLANNED_MIN_MINUTES, sessionDay, type PlannedEffort, type PlannedSession, type PlannedSessionDraft } from '@/domain/plannedSession';

import type { RoutineLevelId, RoutineSessionType } from './catalogue';

/**
 * IronFire Workouts (planned_sessions) takes 1 to 240 minutes once migration
 * 20261205060000_planned_sessions_one_minute.sql is applied. Before that the
 * table still refuses under 10, so a short write that fails stays on the phone.
 */
export const CALENDAR_MIN_MINUTES = PLANNED_MIN_MINUTES;
export const CALENDAR_MAX_MINUTES = PLANNED_MAX_MINUTES;
/** The old table floor. A refused write below it is reported as a short session kept on the phone. */
export const LEGACY_CALENDAR_MIN_MINUTES = 10;
export const LOCAL_LOG_LIMIT = 40;
export const LOCAL_LOG_STORAGE_KEY = 'charioteer.guidedRoutine.log.v1';

export type GuidedCompletion = {
  programmeId: string;
  programmeName: string;
  levelId: RoutineLevelId;
  levelName: string;
  day: number;
  sessionType: RoutineSessionType;
  startedAt: string;
  endedAt: string;
  exercisesCompleted: number;
  exerciseCount: number;
};

export type LocalLogReason = 'short' | 'long' | 'invalid' | 'short-refused' | 'save-failed';

export type LocalRoutineLog = {
  id: string;
  programmeId: string;
  programmeName: string;
  levelName: string;
  day: number;
  sessionType: RoutineSessionType;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  exercisesCompleted: number;
  exerciseCount: number;
  reason: LocalLogReason;
};

export type GuidedLogPlan =
  | {
    where: 'calendar';
    action: 'completed';
    id: string;
    minutes: number;
    draft: PlannedSessionDraft & { doneAt: string };
  }
  | {
    where: 'calendar';
    action: 'created';
    minutes: number;
    doneAt: string;
    draft: PlannedSessionDraft;
  }
  | { where: 'phone'; reason: Exclude<LocalLogReason, 'save-failed' | 'short-refused'>; record: LocalRoutineLog };

export type GuidedSaveResult =
  | { where: 'calendar'; action: 'created' | 'completed'; sessionType: RoutineSessionType; minutes: number }
  | { where: 'phone'; reason: LocalLogReason };

export type GuidedSaveDeps = {
  existing: readonly PlannedSession[];
  id: string;
  savePlannedSession(input: PlannedSessionDraft): Promise<void>;
  updatePlannedSession(id: string, input: PlannedSessionDraft & { doneAt: string | null }): Promise<void>;
  readLocal(): Promise<string | null>;
  writeLocal(value: string): Promise<void>;
};

export const NOTHING_SAVED_LINE = 'Nothing saved. Tick Done on a move to log it.';

export function effortForLevel(level: RoutineLevelId): PlannedEffort {
  if (level === 'beginner') return 'easy';
  if (level === 'intermediate') return 'moderate';
  return 'hard';
}

export function routineNote(completion: Pick<GuidedCompletion, 'programmeName' | 'levelName' | 'day'>): string {
  return `${completion.programmeName} · ${completion.levelName} · Day ${completion.day}`.slice(0, 280);
}

export function elapsedMinutes(startedAt: string, endedAt: string): number | null {
  const started = Date.parse(startedAt);
  const ended = Date.parse(endedAt);
  if (!Number.isFinite(started) || !Number.isFinite(ended) || ended < started) return null;
  return Math.round((ended - started) / 60_000);
}

export function elapsedSeconds(startedAt: string, endedAt: string): number | null {
  const started = Date.parse(startedAt);
  const ended = Date.parse(endedAt);
  if (!Number.isFinite(started) || !Number.isFinite(ended) || ended < started) return null;
  return Math.round((ended - started) / 1000);
}

function localRecord(completion: GuidedCompletion, id: string, reason: LocalLogReason, durationSeconds: number): LocalRoutineLog {
  return {
    id,
    programmeId: completion.programmeId,
    programmeName: completion.programmeName,
    levelName: completion.levelName,
    day: completion.day,
    sessionType: completion.sessionType,
    startedAt: completion.startedAt,
    endedAt: completion.endedAt,
    durationSeconds,
    exercisesCompleted: completion.exercisesCompleted,
    exerciseCount: completion.exerciseCount,
    reason,
  };
}

function openSession(existing: readonly PlannedSession[], completion: GuidedCompletion): PlannedSession | null {
  const day = sessionDay({ startsAt: completion.startedAt });
  const start = Date.parse(completion.startedAt);
  const open = existing.filter((session) => !session.doneAt && session.sessionType === completion.sessionType && sessionDay(session) === day);
  open.sort((left, right) => Math.abs(Date.parse(left.startsAt) - start) - Math.abs(Date.parse(right.startsAt) - start));
  return open[0] ?? null;
}

/**
 * Create a done strength or HIIT plan, or mark today's matching plan done.
 * A length outside 1 to 240 minutes cannot use that table, so it stays on the phone.
 * This does not write a workout to Apple Health.
 */
export function planGuidedLog(input: {
  completion: GuidedCompletion;
  existing: readonly PlannedSession[];
  id: string;
}): GuidedLogPlan {
  const minutes = elapsedMinutes(input.completion.startedAt, input.completion.endedAt);
  const seconds = elapsedSeconds(input.completion.startedAt, input.completion.endedAt);
  if (minutes == null || seconds == null) {
    return { where: 'phone', reason: 'invalid', record: localRecord(input.completion, input.id, 'invalid', 0) };
  }
  if (minutes < CALENDAR_MIN_MINUTES || minutes > CALENDAR_MAX_MINUTES) {
    const reason = minutes < CALENDAR_MIN_MINUTES ? 'short' : 'long';
    return { where: 'phone', reason, record: localRecord(input.completion, input.id, reason, seconds) };
  }
  const match = openSession(input.existing, input.completion);
  if (match) {
    return {
      where: 'calendar',
      action: 'completed',
      id: match.id,
      minutes,
      draft: {
        sessionType: match.sessionType,
        startsAt: match.startsAt,
        durationMinutes: minutes,
        note: match.note.trim() ? match.note : routineNote(input.completion),
        plannedEffort: match.plannedEffort,
        doneAt: input.completion.endedAt,
      },
    };
  }
  return {
    where: 'calendar',
    action: 'created',
    minutes,
    doneAt: input.completion.endedAt,
    draft: {
      id: input.id,
      sessionType: input.completion.sessionType,
      startsAt: input.completion.startedAt,
      durationMinutes: minutes,
      note: routineNote(input.completion),
      plannedEffort: effortForLevel(input.completion.levelId),
    },
  };
}

export function parseLocalLogs(raw: string | null): LocalRoutineLog[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((row) => {
      const log = asLocalLog(row);
      return log ? [log] : [];
    });
  } catch {
    return [];
  }
}

function asLocalLog(row: unknown): LocalRoutineLog | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  const reason = record.reason;
  if (reason !== 'short' && reason !== 'long' && reason !== 'invalid' && reason !== 'short-refused' && reason !== 'save-failed') return null;
  if (record.sessionType !== 'strength' && record.sessionType !== 'hiit') return null;
  if (typeof record.id !== 'string' || typeof record.programmeId !== 'string' || typeof record.programmeName !== 'string') return null;
  if (typeof record.levelName !== 'string' || typeof record.startedAt !== 'string' || typeof record.endedAt !== 'string') return null;
  if (typeof record.day !== 'number' || typeof record.durationSeconds !== 'number') return null;
  if (typeof record.exercisesCompleted !== 'number' || typeof record.exerciseCount !== 'number') return null;
  return {
    id: record.id,
    programmeId: record.programmeId,
    programmeName: record.programmeName,
    levelName: record.levelName,
    day: record.day,
    sessionType: record.sessionType,
    startedAt: record.startedAt,
    endedAt: record.endedAt,
    durationSeconds: record.durationSeconds,
    exercisesCompleted: record.exercisesCompleted,
    exerciseCount: record.exerciseCount,
    reason,
  };
}

async function remember(deps: GuidedSaveDeps, record: LocalRoutineLog): Promise<void> {
  try {
    const next = [...parseLocalLogs(await deps.readLocal()), record].slice(-LOCAL_LOG_LIMIT);
    await deps.writeLocal(JSON.stringify(next));
  } catch {
    // The completion line still tells the truth if the phone store is full or locked.
  }
}

/** Writes the plan, then marks it done. A failed write is kept on the phone instead. */
export async function saveGuidedCompletion(deps: GuidedSaveDeps, completion: GuidedCompletion): Promise<GuidedSaveResult> {
  const plan = planGuidedLog({ completion, existing: deps.existing, id: deps.id });
  if (plan.where === 'phone') {
    await remember(deps, plan.record);
    return { where: 'phone', reason: plan.reason };
  }
  try {
    if (plan.action === 'created') {
      const id = plan.draft.id ?? deps.id;
      await deps.savePlannedSession({ ...plan.draft, id });
      await deps.updatePlannedSession(id, {
        sessionType: plan.draft.sessionType,
        startsAt: plan.draft.startsAt,
        durationMinutes: plan.draft.durationMinutes,
        note: plan.draft.note,
        plannedEffort: plan.draft.plannedEffort,
        doneAt: plan.doneAt,
      });
    } else {
      await deps.updatePlannedSession(plan.id, plan.draft);
    }
    return { where: 'calendar', action: plan.action, sessionType: completion.sessionType, minutes: plan.minutes };
  } catch {
    // Until the one-minute migration is applied the table refuses a short session. Keep it here, as before.
    const reason: LocalLogReason = plan.minutes < LEGACY_CALENDAR_MIN_MINUTES ? 'short-refused' : 'save-failed';
    await remember(deps, localRecord(completion, deps.id, reason, elapsedSeconds(completion.startedAt, completion.endedAt) ?? 0));
    return { where: 'phone', reason };
  }
}

export const SAVED_TO_WORKOUTS_LINE = 'Saved to IronFire Workouts.';

/** Honest about where it went. A phone-only line never claims the account saved it. */
export function saveStatusLine(result: GuidedSaveResult): string {
  if (result.where === 'calendar') return SAVED_TO_WORKOUTS_LINE;
  if (result.reason === 'short') return 'Saved on this phone. IronFire Workouts needs at least 1 minute, so this one stays here.';
  if (result.reason === 'short-refused') return "Saved on this phone. IronFire Workouts didn't take this short session, so it stays here.";
  if (result.reason === 'long') return 'Saved on this phone. IronFire Workouts stops at 240 minutes, so this longer session stays here.';
  if (result.reason === 'invalid') return 'Saved on this phone. The time on this session could not be read.';
  return 'Saved on this phone. IronFire Workouts did not update.';
}

/** The save went wrong, rather than the session being too short or long for the table. */
export function saveFailed(result: GuidedSaveResult | null): boolean {
  return result?.where === 'phone' && result.reason === 'save-failed';
}
