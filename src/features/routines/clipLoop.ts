/**
 * Move clips are short MP4s. expo-video on iOS loops by seeking to the start and
 * calling play in the same turn. The seek has not finished, so play does not
 * start another pass and the figure stays on the last frame.
 * These rules decide when to play again or to rewind, including after the app
 * returns to the foreground.
 */

export type ClipSnapshot = {
  playing: boolean;
  currentTime: number;
  duration: number;
};

export type ClipLoopReason = 'ended' | 'foreground' | 'watch';

export type ClipLoopCommand = 'play' | 'restart';

const END_SLOP_SECONDS = 0.25;

export function clipNearEnd(clip: ClipSnapshot): boolean {
  return Number.isFinite(clip.duration) && clip.duration > 0 && clip.currentTime >= clip.duration - END_SLOP_SECONDS;
}

/** Null means leave the clip alone. Restart rewinds, then plays. Play resumes in place. */
export function clipLoopCommand(clip: ClipSnapshot, reason: ClipLoopReason): ClipLoopCommand | null {
  if (reason === 'ended') return 'restart';
  if (clip.playing) return null;
  return clipNearEnd(clip) ? 'restart' : 'play';
}

export function applyClipCommand(
  clip: { currentTime: number; play: () => void },
  command: ClipLoopCommand,
): void {
  if (command === 'restart') clip.currentTime = 0;
  clip.play();
}
