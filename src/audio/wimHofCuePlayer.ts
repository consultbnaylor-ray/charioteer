import { WIM_HOF_CUE_SOURCES } from '@/audio/wimHofCueSources';
import { ensureCueAudioMode } from '@/audio/cueAudioMode';
import { setCueDuck } from '@/audio/cueDuck';
import { wimHofCueForLine } from '@/domain/wimHofCues';

type CueStatus = { didJustFinish: boolean; duration: number; currentTime?: number; playing?: boolean };

type CuePlayer = {
  play(): void;
  pause(): void;
  remove(): void;
  loop: boolean;
  volume: number;
  addListener(event: 'playbackStatusUpdate', listener: (status: CueStatus) => void): { remove(): void };
};

/** The clip being loaded or spoken. player is null while expo-audio is still loading. */
type Current = {
  gen: number;
  id: string;
  /** True once iOS has said this clip is playing. A later playing:false that is not our doing is an outside pause. */
  everPlaying: boolean;
  /** Times an outside pause has been undone for this clip. */
  resumes: number;
  player: CuePlayer | null;
  sub: { remove(): void } | null;
  timer: ReturnType<typeof setTimeout> | null;
  /** When the clip was asked to start, for the hard ceiling on the safety timer. */
  startedAt: number;
  /** The last status iOS reported, and when it arrived. */
  status: { playing: boolean; duration: number; currentTime: number; at: number } | null;
};

/**
 * How long a finished clip's player is kept alive after iOS reports the end.
 * didJustFinish fires when the last sample is handed to the audio output, not when it is heard.
 * Tearing the player down (pause, remove) at that moment flushes what is still in the output
 * buffer: the end of the last word on the speaker, and more on Bluetooth headphones.
 */
export const CUE_DRAIN_MS = 600;
/** Safety net when no status update ever arrives. Longer than the longest clip. */
const CUE_SAFETY_MS = 15_000;
/**
 * The safety timer is only a net for a clip that never reports its end (didJustFinish is reliable, so it
 * normally never fires). It waits this long past the clip's own length, counted from when the clip was asked
 * to start, because a late start (a Bluetooth route waking up can take a second or more with the clock stood
 * still at 0) must not make it fire before the clip has been heard.
 */
export const CUE_SAFETY_CEILING_MS = 5_000;

/** Most times one clip is resumed after an outside pause (an interruption, a route change, the app backgrounding). */
const MAX_RESUMES = 4;

/**
 * Why a clip was stopped. Only the user's own tap (pause, Stop, Breathe in) or leaving the screen may cut a clip off.
 * Nothing in the automatic flow calls stopCue at all: a new line waits for the clip, a timer only fires well after its end.
 */
export type CueStopReason = 'user' | 'leave';

export type CueTraceEvent = {
  at: number;
  event: 'play' | 'queued' | 'finished' | 'stop' | 'outside-pause' | 'resume' | 'safety';
  id?: string;
  reason?: string;
};
const trace: CueTraceEvent[] = [];
function note(event: CueTraceEvent['event'], id?: string, reason?: string): void {
  trace.push({ at: Date.now(), event, id, reason });
  if (trace.length > 200) trace.shift();
}
/** What the cue player did, in order. For tests and for finding out afterwards why a clip ended. */
export function cueTrace(): readonly CueTraceEvent[] {
  return trace;
}
export function clearCueTrace(): void {
  trace.length = 0;
}

let generation = 0;
let current: Current | null = null;
/** A line asked for while a clip was still speaking. It plays as soon as that clip has finished. */
let pending: string | null = null;
/** Finished players left to drain, each released on its own timer. */
const tails = new Map<CuePlayer, ReturnType<typeof setTimeout>>();
let unduckTimer: ReturnType<typeof setTimeout> | null = null;

/** True while a clip is loading, speaking, or still draining. Meditation music uses this so it does not deactivate the session under a cue. */
export function cueIsAudible(): boolean {
  return current != null || tails.size > 0;
}

function releasePlayer(player: CuePlayer): void {
  try {
    player.pause();
    player.remove();
  } catch {
    // Already released by the native side.
  }
}

function releaseCurrent(): void {
  const playing = current;
  current = null;
  if (!playing) return;
  try {
    playing.sub?.remove();
  } catch {
    // Already released.
  }
  if (playing.timer) clearTimeout(playing.timer);
  if (playing.player) releasePlayer(playing.player);
}

function releaseTails(): void {
  for (const [player, timer] of tails) {
    clearTimeout(timer);
    releasePlayer(player);
  }
  tails.clear();
}

function clearUnduck(): void {
  if (unduckTimer) clearTimeout(unduckTimer);
  unduckTimer = null;
}

/**
 * This clip has handed its last sample to the output. Let it drain on its own timer,
 * then play the waiting line straight away, or restore the music once the tail has been heard.
 */
function finish(gen: number): void {
  const playing = current;
  if (!playing || playing.gen !== gen) return;
  current = null;
  note('finished', playing.id);
  try {
    playing.sub?.remove();
  } catch {
    // Already released.
  }
  if (playing.timer) clearTimeout(playing.timer);
  const player = playing.player;
  if (player) {
    tails.set(player, setTimeout(() => {
      tails.delete(player);
      releasePlayer(player);
    }, CUE_DRAIN_MS));
  }
  const next = pending;
  pending = null;
  if (next != null && start(next)) return;
  clearUnduck();
  unduckTimer = setTimeout(() => {
    unduckTimer = null;
    if (!current) setCueDuck(false);
  }, CUE_DRAIN_MS);
}

/** The net under didJustFinish: finish only once the clip is well past its length, counted from the request to play. */
function safety(gen: number): void {
  const playing = current;
  if (!playing || playing.gen !== gen) return;
  const lengthMs = playing.status && playing.status.duration > 0 ? playing.status.duration * 1000 : CUE_SAFETY_MS;
  const waitMs = playing.startedAt + lengthMs + CUE_SAFETY_CEILING_MS - Date.now();
  if (waitMs > 0) {
    playing.timer = setTimeout(() => safety(gen), waitMs);
    return;
  }
  note('safety', playing.id);
  finish(gen);
}

/** Stop the current clip now, drop any waiting line, and restore the music volume. */
export function stopCue(reason: CueStopReason = 'user'): void {
  if (current) note('stop', current.id, reason);
  generation += 1;
  pending = null;
  clearUnduck();
  releaseCurrent();
  releaseTails();
  setCueDuck(false);
}

function start(text: string): boolean {
  const cue = wimHofCueForLine(text);
  const source = cue ? WIM_HOF_CUE_SOURCES[cue.id] : undefined;
  if (source == null) return false;
  const gen = ++generation;
  releaseCurrent();
  clearUnduck();
  current = { gen, id: cue!.id, everPlaying: false, resumes: 0, player: null, sub: null, timer: null, startedAt: Date.now(), status: null };
  note('play', cue!.id);
  current.timer = setTimeout(() => safety(gen), CUE_SAFETY_MS);
  setCueDuck(true);
  void import('expo-audio')
    .then(async (audio) => {
      // The session mode is set before the clip exists, so nothing reconfigures the session while it plays.
      const { TESTFLIGHT_SPEECH_ON } = await import('@/activity/speakLine');
      await ensureCueAudioMode(audio, TESTFLIGHT_SPEECH_ON);
      const loading = current;
      if (!loading || loading.gen !== gen) return;
      // keepAudioSessionActive: otherwise expo-audio deactivates the iOS audio session about
      // 100 ms after a clip ends or pauses, which cuts off the tail still in the output and makes
      // Bluetooth headphones wake up again (clipping the start) for the next cue.
      const player = audio.createAudioPlayer(source, { keepAudioSessionActive: true }) as unknown as CuePlayer;
      player.loop = false;
      player.volume = 1;
      loading.player = player;
      loading.sub = player.addListener('playbackStatusUpdate', (status) => {
        const playing = current;
        if (!playing || playing.gen !== gen) return;
        if (status.didJustFinish) {
          finish(gen);
          return;
        }
        if (status.playing === true) playing.everPlaying = true;
        const left = status.duration - (status.currentTime ?? status.duration);
        // Not within 0.3 s of the end: right at the end iOS also reports playing:false just before didJustFinish.
        if (status.playing === false && playing.everPlaying && playing.resumes < MAX_RESUMES && status.duration > 0 && left > 0.3) {
          // Something outside the screen paused a clip that had been playing and had not ended: an audio
          // interruption, a route change, or the app going to the background. Carry on from where it stopped.
          playing.resumes += 1;
          note('outside-pause', playing.id);
          try {
            player.play();
            note('resume', playing.id);
          } catch {
            // The native player is gone; the safety timer ends the cue.
          }
        }
        playing.status = {
          playing: status.playing !== false,
          duration: status.duration,
          currentTime: status.currentTime ?? 0,
          at: Date.now(),
        };
        if (status.duration > 0) {
          // Re-aim the safety net at the clip's length plus the ceiling, counted from when it was asked to play.
          if (playing.timer) clearTimeout(playing.timer);
          playing.timer = setTimeout(() => safety(gen), status.duration * 1000 + CUE_SAFETY_CEILING_MS);
        }
      });
      player.play();
    })
    .catch(() => {
      const loading = current;
      if (!loading || loading.gen !== gen) return;
      releaseCurrent();
      pending = null;
      setCueDuck(false);
    });
  return true;
}

/**
 * Play the bundled Zagan clip for this exact line.
 * A clip that is still speaking is never cut off by the next line: the new line waits and plays
 * straight after it. Only stopCue (pause, Stop, or the Breathe in tap) cuts a clip short.
 * Returns false when there is no clip, so the caller can fall back to expo-speech.
 */
export function playCue(text: string): boolean {
  const cue = wimHofCueForLine(text);
  if (!cue || WIM_HOF_CUE_SOURCES[cue.id] == null) return false;
  if (current) {
    // Still loading or speaking. Keep only the newest waiting line.
    pending = text;
    note('queued', cue.id);
    return true;
  }
  return start(text);
}
