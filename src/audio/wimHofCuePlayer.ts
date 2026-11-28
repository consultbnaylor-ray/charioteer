import { WIM_HOF_CUE_SOURCES } from '@/audio/wimHofCueSources';
import { setCueDuck } from '@/audio/cueDuck';
import { wimHofCueForLine } from '@/domain/wimHofCues';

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

/** Stop the current clip, if any, and restore the music volume. */
export function stopCue(): void {
  generation += 1;
  release();
  setCueDuck(false);
}

/**
 * Play the bundled Zagan clip for this exact line.
 * Returns false when there is no clip, so the caller can fall back to expo-speech.
 */
export function playCue(text: string): boolean {
  const cue = wimHofCueForLine(text);
  const source = cue ? WIM_HOF_CUE_SOURCES[cue.id] : undefined;
  if (source == null) return false;
  const gen = ++generation;
  release();
  setCueDuck(true);
  void import('expo-audio')
    .then((audio) => {
      if (gen !== generation) return;
      const player = audio.createAudioPlayer(source) as unknown as CuePlayer;
      player.loop = false;
      player.volume = 1;
      const sub = player.addListener('playbackStatusUpdate', (status) => {
        if (gen !== generation) return;
        if (status.didJustFinish) {
          finish(gen);
          return;
        }
        if (status.duration > 0 && current?.timer && current.player === player) {
          clearTimeout(current.timer);
          current.timer = setTimeout(() => finish(gen), Math.ceil(status.duration * 1000) + 400);
        }
      });
      current = {
        player,
        sub,
        timer: setTimeout(() => finish(gen), 15_000),
      };
      player.play();
    })
    .catch(() => {
      if (gen === generation) {
        release();
        setCueDuck(false);
      }
    });
  return true;
}
