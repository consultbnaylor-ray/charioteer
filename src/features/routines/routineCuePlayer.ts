import { setCueDuck } from '@/audio/cueDuck';

import manifest from './zaganCueManifest.json';
import { zaganCueClips } from './zaganCueLine';
import { ROUTINE_ZAGAN_SOURCES } from './zaganCueSources';

type CueStatus = { didJustFinish: boolean; duration: number };

type CuePlayer = {
  play(): void;
  pause(): void;
  remove(): void;
  loop: boolean;
  volume: number;
  addListener(event: 'playbackStatusUpdate', listener: (status: CueStatus) => void): { remove(): void };
};

type Current = {
  player: CuePlayer;
  sub: { remove(): void };
  timer: ReturnType<typeof setTimeout> | null;
};

let generation = 0;
let current: Current | null = null;

const available = new Set(Object.keys(ROUTINE_ZAGAN_SOURCES));

function release(): void {
  const playing = current;
  current = null;
  if (!playing) return;
  try {
    playing.sub.remove();
  } catch {
    // Already released.
  }
  if (playing.timer) clearTimeout(playing.timer);
  try {
    playing.player.pause();
    playing.player.remove();
  } catch {
    // Already released by the native side.
  }
}

function finish(gen: number): void {
  if (gen !== generation) return;
  generation += 1;
  release();
  setCueDuck(false);
}

/** Stop the cue sequence and restore the music volume. */
export function stopRoutineCue(): void {
  generation += 1;
  release();
  setCueDuck(false);
}

/**
 * Play the Zagan clips for this spoken line, in order.
 * Returns false when any part has no clip, so the caller can speak the whole line.
 */
export function playRoutineCue(line: string): boolean {
  const clips = zaganCueClips(line, manifest, available);
  if (!clips) return false;
  const ids = clips;
  const gen = ++generation;
  release();
  setCueDuck(true);
  void import('expo-audio')
    .then((audio) => {
      if (gen !== generation) return;
      const playAt = (index: number) => {
        if (gen !== generation) return;
        release();
        if (index >= ids.length) {
          finish(gen);
          return;
        }
        const id = ids[index];
        const source = id ? ROUTINE_ZAGAN_SOURCES[id] : undefined;
        if (source == null) {
          finish(gen);
          return;
        }
        const player = audio.createAudioPlayer(source) as unknown as CuePlayer;
        player.loop = false;
        player.volume = 1;
        const advance = () => {
          if (gen !== generation || current?.player !== player) return;
          playAt(index + 1);
        };
        const sub = player.addListener('playbackStatusUpdate', (status) => {
          if (status.didJustFinish) advance();
        });
        const recorded = id ? (manifest.clips as Record<string, { durationMs: number }>)[id]?.durationMs : undefined;
        current = {
          player,
          sub,
          timer: setTimeout(advance, (recorded ?? 8000) + 500),
        };
        player.play();
      };
      playAt(0);
    })
    .catch(() => {
      if (gen === generation) {
        release();
        setCueDuck(false);
      }
    });
  return true;
}
