import type { GratitudeEntry } from './gratitude';
import { isDuplicateWrite } from './writes';

/**
 * The composer saves its line once. "Choose photo" and "Add to the diary"
 * can both need the row, so they share one insert. A second tap while the
 * first insert is still running waits for that insert instead of adding the
 * line again. Known ids come from the insert, not from the snapshot, because
 * the snapshot can lag a successful insert.
 */
export type ComposerSave = {
  /** The saved id, starting the insert only when nothing is saved or saving. */
  ensure(insert: () => Promise<string>): Promise<{ id: string; created: boolean }>;
  id(): string | null;
  /** Forget the saved line, for a cleared composer or a deleted line. */
  reset(): void;
};

export function createComposerSave(): ComposerSave {
  let saved: string | null = null;
  let inflight: Promise<string> | null = null;
  let generation = 0;
  return {
    async ensure(insert) {
      if (saved) return { id: saved, created: false };
      if (inflight) return { id: await inflight, created: false };
      const mine = generation;
      const run = insert();
      inflight = run;
      try {
        const id = await run;
        if (mine === generation) saved = id;
        return { id, created: true };
      } finally {
        if (inflight === run) inflight = null;
      }
    },
    id: () => saved,
    reset() {
      generation += 1;
      saved = null;
      inflight = null;
    },
  };
}

/** A retry of the same upload finds its file already stored. That counts as stored. */
export function isStoredAlready(error: { statusCode?: string | number; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return String(error.statusCode ?? '') === '409' || isDuplicateWrite(error);
}

/** Keeps a just-saved line on screen when the reload after the insert lagged or failed. */
export function withSavedGratitudeEntry(entries: readonly GratitudeEntry[], entry: GratitudeEntry): GratitudeEntry[] {
  if (entries.some((item) => item.id === entry.id)) return [...entries];
  return [entry, ...entries];
}

/** One switch per photo. Numbers only appear when there is more than one photo to tell apart. */
export function gratitudePhotoShareLabel(index: number, total: number): string {
  return total > 1 ? `Include photo ${index + 1}` : 'Include photo';
}
