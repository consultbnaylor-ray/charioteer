import { setCueDuck } from '@/audio/cueDuck';

import manifest from './zaganCueManifest.json';
import { zaganCueClips } from './zaganCueLine';
import { ROUTINE_ZAGAN_SOURCES } from './zaganCueSources';

type CueStatus = { didJustFinish: boolean; duration: number; currentTime?: number };

type CuePlayer = {
  play(): void;
  pause(): void;
  remove(): void;
  loop: boolean;
  volume: number;
  addListener(event: 'playbackStatusUpdate', listener: (status: CueStatus) => void): { remove(): void };
};

/** The line being spoken: its clips in order, and the one being loaded or played now. */
type Current = {
  gen: number;
  ids: readonly string[];
  index: number;
  /** Null while expo-audio is still loading the clip. */
  player: CuePlayer | null;
  sub: { remove(): void } | null;
  timer: ReturnType<typeof setTimeout> | null;
};

/**
 * How long a finished clip's player is kept alive after iOS reports the end.
 * didJustFinish fires when the last sample is handed to the audio output, not when it is heard.
 * Tearing the player down (pause, remove) at that moment flushes what is still in the output
 * buffer: the end of the last word on the speaker, and more on Bluetooth headphones.
 */
export const CUE_DRAIN_MS = 600;
/** Extra time past a clip's recorded length before the safety timer gives up on it. Covers load latency. */
const LOAD_MARGIN_MS = 2_000;
/** Margin past the time left in a clip, once it is playing, before the safety timer gives up on it. */
const PLAY_MARGIN_MS = 400;

const available = new Set(Object.keys(ROUTINE_ZAGAN_SOURCES));

let generation = 0;
let current: Current | null = null;
/** A line asked for while another was still speaking. It plays as soon as that one has finished. */
let pending: readonly string[] | null = null;
/** Finished players left to drain, each released on its own timer. */
const tails = new Map<CuePlayer, ReturnType<typeof setTimeout>>();
let unduckTimer: ReturnType<typeof setTimeout> | null = null;

function releasePlayer(player: CuePlayer): void {
  try {
    player.pause();
    player.remove();
  } catch {
    // Already released by the native side.
  }
}

function dropListeners(playing: Current): void {
  try {
    playing.sub?.remove();
  } catch {
    // Already released.
  }
  playing.sub = null;
  if (playing.timer) clearTimeout(playing.timer);
  playing.timer = null;
}

/** Stop the clip now. Used only when the caller really cuts the line short. */
function releaseCurrent(): void {
  const playing = current;
  current = null;
  if (!playing) return;
  dropListeners(playing);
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

/** Leave this clip's player to drain on its own timer, then release it. */
function drain(player: CuePlayer | null): void {
  if (!player) return;
  tails.set(player, setTimeout(() => {
    tails.delete(player);
    releasePlayer(player);
  }, CUE_DRAIN_MS));
}

/**
 * The whole line has handed its last sample to the output. Play the waiting line straight away,
 * or restore the music once the tail has been heard.
 */
function finishLine(gen: number): void {
  const playing = current;
  if (!playing || playing.gen !== gen) return;
  current = null;
  dropListeners(playing);
  drain(playing.player);
  const next = pending;
  pending = null;
  if (next && start(next)) return;
  clearUnduck();
  unduckTimer = setTimeout(() => {
    unduckTimer = null;
    if (!current) setCueDuck(false);
  }, CUE_DRAIN_MS);
}

/** This clip is done. Let it drain, and go on to the next clip of the line, or end the line. */
function clipDone(gen: number): void {
  const playing = current;
  if (!playing || playing.gen !== gen) return;
  if (playing.index + 1 >= playing.ids.length) {
    finishLine(gen);
    return;
  }
  dropListeners(playing);
  drain(playing.player);
  playing.player = null;
  playing.index += 1;
  playClip(gen);
}

function armSafety(gen: number, ms: number): void {
  const playing = current;
  if (!playing || playing.gen !== gen) return;
  if (playing.timer) clearTimeout(playing.timer);
  playing.timer = setTimeout(() => clipDone(gen), ms);
}

function recordedMs(id: string | undefined): number {
  const recorded = id ? (manifest.clips as Record<string, { durationMs: number } | undefined>)[id]?.durationMs : undefined;
  return recorded ?? 8_000;
}

function playClip(gen: number): void {
  const playing = current;
  if (!playing || playing.gen !== gen) return;
  const index = playing.index;
  const id = playing.ids[index];
  const source = id ? ROUTINE_ZAGAN_SOURCES[id] : undefined;
  if (source == null) {
    finishLine(gen);
    return;
  }
  armSafety(gen, recordedMs(id) + LOAD_MARGIN_MS);
  void import('expo-audio')
    .then((audio) => {
      const loading = current;
      if (!loading || loading.gen !== gen || loading.index !== index) return;
      // keepAudioSessionActive: otherwise expo-audio deactivates the iOS audio session about
      // 100 ms after a clip ends or pauses, which cuts off the tail still in the output and makes
      // Bluetooth headphones wake up again (clipping the start) for the next clip.
      const player = audio.createAudioPlayer(source, { keepAudioSessionActive: true }) as unknown as CuePlayer;
      player.loop = false;
      player.volume = 1;
      loading.player = player;
      loading.sub = player.addListener('playbackStatusUpdate', (status) => {
        const now = current;
        if (!now || now.gen !== gen || now.index !== index) return;
        if (status.didJustFinish) {
          clipDone(gen);
          return;
        }
        if (status.duration > 0) {
          // Safety net only, in case didJustFinish never arrives: the time left in the clip, plus a margin.
          const left = Math.max(0, status.duration - (status.currentTime ?? 0));
          armSafety(gen, Math.ceil(left * 1000) + PLAY_MARGIN_MS);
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
}

function start(ids: readonly string[]): boolean {
  if (ids.length === 0) return false;
  const gen = ++generation;
  releaseCurrent();
  clearUnduck();
  current = { gen, ids, index: 0, player: null, sub: null, timer: null };
  setCueDuck(true);
  playClip(gen);
  return true;
}

/** Stop the line now, drop any waiting line, and restore the music volume. For pause, Stop and Skip. */
export function stopRoutineCue(): void {
  generation += 1;
  pending = null;
  clearUnduck();
  releaseCurrent();
  releaseTails();
  setCueDuck(false);
}

/**
 * Play the Zagan clips for this spoken line, in order.
 * A line that is still speaking is never cut off by the next one: the new line waits and plays
 * straight after it. Pass `cut: true` for Skip and Back, which end the line on screen at once.
 * Pause, Stop and leaving the screen use stopRoutineCue.
 * Returns false when any part has no clip, so the caller can speak the whole line.
 */
export function playRoutineCue(line: string, options: { cut?: boolean } = {}): boolean {
  const clips = zaganCueClips(line, manifest, available);
  if (!clips) return false;
  if (options.cut) {
    pending = null;
    start(clips);
    return true;
  }
  if (current) {
    // Still loading or speaking. Keep only the newest waiting line.
    pending = clips;
    return true;
  }
  return start(clips);
}
