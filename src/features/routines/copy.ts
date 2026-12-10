/** Pending Ben's approval. Change the wording here, not in the screens. */

export const ROUTINE_SAFETY = "Warm up first. Stop if you feel pain. If you have a health condition, or haven't exercised for a while, check with your GP before you start.";

export const ROUTINE_SOURCE = {
  arms: 'Based on NHS strength advice and ACSM guidance: 1–3 sets of 8–12 reps, 2–3 non-consecutive days a week.',
  legs: 'Based on NHS strength exercises and ACSM guidance: start with 1–3 sets of 8–12 reps, 2–3 days a week.',
  'home-gym-hiit': 'Based on NHS and ACSM interval-training guidance: short hard efforts with rests, after a warm-up.',
  'build-arm-muscle': "Based on ACSM's 2026 position stand and Schoenfeld's meta-analyses: about 10+ sets per muscle a week, trained twice a week.",
  core: 'Based on Stuart McGill\'s core-training research and NHS strength guidance.',
  'chest-shoulders': 'Based on ACSM\'s 2026 position stand: train each muscle at least twice a week, around 10 sets a week to build muscle.',
} as const;

export type RoutineCopyId = keyof typeof ROUTINE_SOURCE;

export const MOVE_UP_LINE = 'Hit the top of the rep range on all sets, then go to the next level.';

/** Pending approval. Shown with Dumbbell squats. */
export const DUMBBELL_SQUAT_SAFETY = 'Choose a weight you can control for every rep.';

export function routineSource(programmeId: string): string | null {
  if (programmeId in ROUTINE_SOURCE) return ROUTINE_SOURCE[programmeId as RoutineCopyId];
  return null;
}

/** Rep-range programmes with another level to move to. HIIT and a one-level list do not. */
export function showsMoveUp(programmeId: string, levelCount: number): boolean {
  return levelCount > 1 && programmeId !== 'home-gym-hiit';
}

export const WARM_UP_TITLE = 'Warm-up';
export const WARM_UP_MINUTES = '3–6 min';
export const WARM_UP_MOVES = [
  { name: 'March on the spot', dose: '1 min' },
  { name: 'Arm circles', dose: '30 s' },
  { name: 'Shoulder rolls', dose: '30 s' },
  { name: 'Easy squats', dose: '10 slow' },
] as const;
export const WARM_UP_HINT = 'Do this for 3–6 min, then start.';

export const COOL_DOWN_TITLE = 'Cool-down';
export const COOL_DOWN_MINUTES = '2–5 min';
export const COOL_DOWN_MOVES = [
  { name: 'Slow march', dose: '1 min' },
  { name: 'Shoulder rolls', dose: '30 s' },
  { name: 'Easy thigh stretch', dose: '30 s each side' },
] as const;
export const COOL_DOWN_HINT = 'Ease off for 2–5 min. Then finish.';

/** Above Start Warm-up on the day preview. Approved by Ben, 5 Dec 2026. */
export const WATCH_START_LINE = 'Recording on a watch? Start a Strength workout on it now.';

/** Header line on the day preview and the player. The level is always shown, and the option when there is one. */
export function sessionHeading(programmeName: string, levelName: string, day: number, optionName?: string | null): string {
  const base = `${programmeName} · ${levelName} · Day ${day}`;
  return optionName ? `${base} · ${optionName}` : base;
}

/** One id for one programme, level, day and option. Screens and player state are keyed on it. */
export function routineSessionKey(programmeId: string, levelId: string, day: string, optionId?: string): string {
  const base = `${programmeId}/${levelId}/${day}`;
  return optionId ? `${base}/${optionId}` : base;
}

/**
 * Screen id for the guided-routine routes. With an id per params, a push with another
 * level opens a new screen. It never reuses the one already open for another level.
 */
export function routineScreenId(name: string, params: Record<string, string | string[] | undefined> | undefined): string | undefined {
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] ?? '' : value ?? '');
  const programme = one(params?.programmeId);
  if (!programme) return undefined;
  return `${name}/${routineSessionKey(programme, one(params?.levelId), one(params?.day), one(params?.option))}`;
}

/** Beside the rest figure in HIIT, where the rest is shorter than a minute. */
export function hiitRestLine(restSeconds: number): string {
  return `Rest for ${restSeconds} s`;
}

/** Hints under the HIIT day list and preview. */
export const HIIT_DAY_HINT = 'Hint: work hard, then rest. Stop early if you need to.';
export const HIIT_PREVIEW_HINT = 'Hint: warm up first. The timer runs each round.';

/** The preview line for a level that repeats its moves with no rest stops. */
export function roundsNoRestLine(rounds: number): string {
  return `${rounds} rounds, no rest stops.`;
}

/** Above the options on a day that can be done more than one way. Pending Ben's approval. */
export const OPTION_PICKER_TITLE = 'Choose your kit';
export const OPTION_PICKER_HINT = 'Hint: the easy 3 minutes match your choice. It is remembered for next time.';

/** Over the step list when a round has many steps. Pending Ben's approval. */
export function stepsToggleLabel(open: boolean, count: number): string {
  return open ? 'Hide the steps' : `See all ${count} steps`;
}

/** Storage key for the option last picked on one programme and level. */
export function routineOptionKey(programmeId: string, levelId: string): string {
  return `charioteer.guidedRoutine.option.${programmeId}.${levelId}.v1`;
}

/** Under the HIIT progress row while doing the short blocks of a hard interval. Pending Ben's approval. */
export function hardLeftLine(clock: string): string {
  return `${clock} left in this hard interval`;
}

/** The folded row at the top of the programme list. */
export const EQUIPMENT_TITLE = 'Equipment needed?';
export const EQUIPMENT_TEXT =
  'Only simple equipment needed for the more advanced strength sessions: dumbbells, a simple workout bench and a pull-up bar. Optional rowing machine and spin bike for the HIIT sessions, plus HIIT with no kit.';

/** Asked before a move is skipped. Rest is skipped without asking. */
export const SKIP_CONFIRM_TITLE = 'Are you sure you want to skip?';
export const SKIP_CONFIRM_CANCEL = 'Cancel';
export const SKIP_CONFIRM_SKIP = 'Skip';
