import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (status: { didJustFinish: boolean; duration: number; currentTime?: number; playing?: boolean }) => void;

type FakePlayer = {
  id: string;
  options: unknown;
  listener: Listener | null;
  played: boolean;
  paused: boolean;
  removed: boolean;
  loop: boolean;
  volume: number;
  play(): void;
  pause(): void;
  remove(): void;
  addListener(event: string, listener: Listener): { remove(): void };
};

const created: FakePlayer[] = [];

vi.mock('@/audio/wimHofCueSources', () => ({
  WIM_HOF_CUE_SOURCES: new Proxy({}, { get: (_target, key) => (typeof key === 'string' ? key : undefined) }),
}));

vi.mock('@/activity/speakLine', () => ({ TESTFLIGHT_SPEECH_ON: true }));

const modes: unknown[] = [];

vi.mock('expo-audio', () => ({
  setAudioModeAsync: async (mode: unknown) => {
    modes.push(mode);
  },
  createAudioPlayer: (source: string, options: unknown) => {
    const player: FakePlayer = {
      id: source,
      options,
      listener: null,
      played: false,
      paused: false,
      removed: false,
      loop: true,
      volume: 0,
      play() {
        this.played = true;
      },
      pause() {
        this.paused = true;
      },
      remove() {
        this.removed = true;
      },
      addListener(_event, listener) {
        this.listener = listener;
        return { remove: () => { this.listener = null; } };
      },
    };
    created.push(player);
    return player;
  },
}));

const { CUE_DRAIN_MS, CUE_SAFETY_CEILING_MS, playCue, stopCue } = await import('@/audio/wimHofCuePlayer');
const { cueDuckGain } = await import('@/audio/cueDuck');

const ROUND_1 = 'Round 1 of 3. Thirty deep breaths. In through the nose, out through the mouth.';
const BIG_IN = 'Big breath in. Fill right up.';
const HOLD = 'Hold for 15 seconds.';

async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  created.length = 0;
});

afterEach(() => {
  stopCue();
  vi.useRealTimers();
});

describe('Wim Hof cue player', () => {
  it('keeps the iOS audio session up so the end of a clip is not flushed', async () => {
    expect(playCue(ROUND_1)).toBe(true);
    await flush();
    expect(created).toHaveLength(1);
    expect(created[0].options).toMatchObject({ keepAudioSessionActive: true });
    expect(created[0].played).toBe(true);
  });

  it('lets a finished clip drain before it is paused, removed, and the music comes back up', async () => {
    playCue(ROUND_1);
    await flush();
    const clip = created[0];
    expect(cueDuckGain()).toBe(0.3);
    clip.listener?.({ didJustFinish: true, duration: 6.3, currentTime: 6.3 });
    expect(clip.paused).toBe(false);
    expect(clip.removed).toBe(false);
    expect(cueDuckGain()).toBe(0.3);
    await vi.advanceTimersByTimeAsync(CUE_DRAIN_MS - 10);
    expect(clip.removed).toBe(false);
    await vi.advanceTimersByTimeAsync(20);
    expect(clip.paused).toBe(true);
    expect(clip.removed).toBe(true);
    expect(cueDuckGain()).toBe(1);
  });

  it('does not cut a clip off when the next line arrives early; it plays straight after', async () => {
    playCue(BIG_IN);
    await flush();
    const bigIn = created[0];
    // The hold step begins while "Fill right up" is still being spoken.
    expect(playCue(HOLD)).toBe(true);
    await flush();
    expect(created).toHaveLength(1);
    expect(bigIn.paused).toBe(false);
    bigIn.listener?.({ didJustFinish: true, duration: 2.6, currentTime: 2.6 });
    await flush();
    expect(created).toHaveLength(2);
    expect(created[1].id).toBe('hold-15');
    expect(created[1].played).toBe(true);
    // The first clip still drains on its own.
    expect(bigIn.removed).toBe(false);
    await vi.advanceTimersByTimeAsync(CUE_DRAIN_MS + 10);
    expect(bigIn.removed).toBe(true);
    expect(created[1].removed).toBe(false);
    expect(cueDuckGain()).toBe(0.3);
  });

  it('waits for a clip that is still loading too', () => {
    playCue(BIG_IN);
    playCue(HOLD);
    return flush().then(() => {
      expect(created.map((player) => player.id)).toEqual(['big-breath-in']);
    });
  });

  it('still stops at once for pause, Stop, or the Breathe in tap, and drops the waiting line', async () => {
    playCue(BIG_IN);
    await flush();
    playCue(HOLD);
    stopCue();
    expect(created[0].paused).toBe(true);
    expect(created[0].removed).toBe(true);
    expect(cueDuckGain()).toBe(1);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(created).toHaveLength(1);
  });

  it('finishes on the safety timer only well after the clip should have ended, if iOS never reports the end', async () => {
    playCue(BIG_IN);
    await flush();
    created[0].listener?.({ didJustFinish: false, duration: 2.6, currentTime: 0 });
    await vi.advanceTimersByTimeAsync(2_600 + 400 + 500);
    expect(created[0].removed).toBe(false);
    await vi.advanceTimersByTimeAsync(CUE_SAFETY_CEILING_MS - 900 + CUE_DRAIN_MS + 50);
    expect(created[0].removed).toBe(true);
    expect(cueDuckGain()).toBe(1);
  });

  it('is not cut off when playback starts late (a Bluetooth route waking up) and the clock stands still', async () => {
    playCue(ROUND_1);
    await flush();
    const clip = created[0];
    // iOS reports the loaded clip, then nothing until the end: no update arrives when playback really starts.
    clip.listener?.({ didJustFinish: false, duration: 6.3, currentTime: 0, playing: false });
    await vi.advanceTimersByTimeAsync(1_400);
    // The old "duration + 400 ms" timer would have fired at 6.7 s and removed the clip at 7.3 s, with the real end at 7.7 s.
    await vi.advanceTimersByTimeAsync(7_500 - 1_400);
    expect(clip.paused).toBe(false);
    expect(clip.removed).toBe(false);
    expect(cueDuckGain()).toBe(0.3);
    clip.listener?.({ didJustFinish: true, duration: 6.3, currentTime: 6.3, playing: false });
    await vi.advanceTimersByTimeAsync(CUE_DRAIN_MS + 10);
    expect(clip.removed).toBe(true);
    expect(cueDuckGain()).toBe(1);
  });

  it('returns false for a line with no clip so expo-speech can say it', () => {
    expect(playCue('not a cue')).toBe(false);
  });
});
