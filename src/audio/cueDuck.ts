/**
 * Soft volume duck for meditation music while a Wim Hof cue clip plays.
 * The music player already sits at MUSIC_VOLUME (0.8). This gain is applied
 * on top, then released when the clip ends or is stopped.
 */
export const CUE_DUCK_GAIN = 0.3;

let ducked = false;
const listeners = new Set<() => void>();

export function setCueDuck(on: boolean): void {
  if (ducked === on) return;
  ducked = on;
  for (const listener of listeners) listener();
}

export function cueDuckGain(): number {
  return ducked ? CUE_DUCK_GAIN : 1;
}

export function onCueDuckChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
