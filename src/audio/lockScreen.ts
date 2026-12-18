/** Shown on the Lock Screen and in Control Centre while meditation music is playing. */
export const LOCK_SCREEN_ARTIST = 'IronFire';

export function lockScreenMetadata(title: string): { title: string; artist: string } {
  return { title, artist: LOCK_SCREEN_ARTIST };
}

/** Play and pause only. Skip buttons would seek inside the loop, not the listen. */
export const LOCK_SCREEN_OPTIONS = { showSeekForward: false, showSeekBackward: false };
