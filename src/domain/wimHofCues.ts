import {
  WIM_HOF_ROUND_CHOICES,
  wimHofCapSpoken,
  wimHofDoneSpoken,
  wimHofSpokenLine,
  type WimHofRounds,
  type WimHofStep,
  type WimHofStepKind,
} from '@/domain/wimHof';

/**
 * Pre-recorded Zagan cue clips for the Wim Hof screen.
 * The spoken texts are the same strings the screen already uses, so a clip
 * is looked up by exact line. Round counts are only 3 or 4, so every line
 * can be recorded in advance.
 * Each clip is encoded with about 350 ms of trailing silence, and no fade on
 * the words themselves, so the last phoneme is not cut off by an end fade or
 * AAC encoder/decoder delay.
 */
export type WimHofCue = {
  id: string;
  text: string;
  /** File name under assets/audio/wimhof-zagan/. */
  file: string;
  /** Clip length including its trailing silence, in ms. Checked against the file by the tests. */
  durationMs: number;
};

/** Measured from the m4a files (mvhd duration). The tests fail if a clip is re-recorded without updating these. */
const CLIP_MS: Record<string, number> = {
  'round-1-of-3': 6919,
  'round-1-of-4': 6765,
  'round-2-of-3': 3709,
  'round-3-of-3': 3704,
  'round-2-of-4': 3935,
  'round-3-of-4': 3674,
  'round-4-of-4': 4305,
  'empty-hold': 5775,
  'big-breath-in': 3295,
  'hold-15': 2405,
  'breathe-out': 1596,
  cap: 4060,
  done: 3364,
};

function clip(id: string, text: string): WimHofCue {
  const durationMs = CLIP_MS[id];
  if (durationMs == null) throw new Error(`Wim Hof cue ${id} has no measured length`);
  return { id, text, file: `${id}.m4a`, durationMs };
}

function cueStep(kind: WimHofStepKind, round: number): WimHofStep {
  return {
    kind,
    cue: 'ready',
    label: '',
    round,
    breath: null,
    ms: 1,
    fromScale: 1,
    toScale: 1,
    startMs: 0,
    open: false,
  };
}

function readyCues(): WimHofCue[] {
  const cues: WimHofCue[] = [];
  for (const rounds of WIM_HOF_ROUND_CHOICES) {
    for (let round = 1; round <= rounds; round += 1) {
      const text = wimHofSpokenLine(cueStep('ready', round), rounds);
      if (!text) continue;
      const id = `round-${round}-of-${rounds}`;
      cues.push(clip(id, text));
    }
  }
  return cues;
}

function mustLine(kind: WimHofStepKind, rounds: WimHofRounds = 3): string {
  const text = wimHofSpokenLine(cueStep(kind, 1), rounds);
  if (!text) throw new Error(`Wim Hof ${kind} has no spoken line`);
  return text;
}

export const WIM_HOF_CUES: readonly WimHofCue[] = [
  ...readyCues(),
  clip('empty-hold', mustLine('emptyHold')),
  clip('big-breath-in', mustLine('bigIn')),
  clip('hold-15', mustLine('hold')),
  clip('breathe-out', mustLine('letGo')),
  clip('cap', wimHofCapSpoken()),
  clip('done', wimHofDoneSpoken()),
];

const CUE_BY_TEXT = new Map(WIM_HOF_CUES.map((cue) => [cue.text, cue]));

/** The clip for this exact spoken line, or null when we should fall back to expo-speech. */
export function wimHofCueForLine(text: string): WimHofCue | null {
  return CUE_BY_TEXT.get(text) ?? null;
}

/** Every distinct line the Wim Hof screen can speak, including cap and done. */
export function allWimHofSpokenLines(): string[] {
  const lines = new Set<string>();
  for (const rounds of WIM_HOF_ROUND_CHOICES) {
    for (const kind of ['ready', 'in', 'out', 'emptyHold', 'bigIn', 'hold', 'letGo'] as const) {
      const maxRound = kind === 'ready' ? rounds : 1;
      for (let round = 1; round <= maxRound; round += 1) {
        const line = wimHofSpokenLine(cueStep(kind, round), rounds);
        if (line) lines.add(line);
      }
    }
  }
  lines.add(wimHofCapSpoken());
  lines.add(wimHofDoneSpoken());
  return [...lines];
}
