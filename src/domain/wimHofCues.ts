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
};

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
      cues.push({ id, text, file: `${id}.m4a` });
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
  { id: 'empty-hold', text: mustLine('emptyHold'), file: 'empty-hold.m4a' },
  { id: 'big-breath-in', text: mustLine('bigIn'), file: 'big-breath-in.m4a' },
  { id: 'hold-15', text: mustLine('hold'), file: 'hold-15.m4a' },
  { id: 'breathe-out', text: mustLine('letGo'), file: 'breathe-out.m4a' },
  { id: 'cap', text: wimHofCapSpoken(), file: 'cap.m4a' },
  { id: 'done', text: wimHofDoneSpoken(), file: 'done.m4a' },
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
