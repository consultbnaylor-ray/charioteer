import { ROUTINE_CATALOGUE } from './catalogue';

/**
 * Licensed transparent looping WebP files, keyed by exercise id.
 * Drop the file at assets/routines/<exercise id>.webp and add a static require:
 *   'knee-push-up': require('../../../assets/routines/knee-push-up.webp'),
 * Metro only bundles a require it can see, so the line has to be written out.
 * RepDB-style loops are the expected pack. Nothing is bundled until that licence is in place.
 */
const FORM_LOOPS: Record<string, number> = {};

export function formLoopSource(animationKey: string): number | null {
  return FORM_LOOPS[animationKey] ?? null;
}

/** Where a later licensed file for this exercise belongs. */
export function formLoopPath(animationKey: string): string {
  return `assets/routines/${animationKey}.webp`;
}

export const FORM_LOOP_FILES: readonly string[] = ROUTINE_CATALOGUE.exercises.map((exercise) => formLoopPath(exercise.animationKey));
