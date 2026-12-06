import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (status: { didJustFinish: boolean; duration: number; currentTime?: number }) => void;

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

vi.mock('./zaganCueSources', () => ({
  ROUTINE_ZAGAN_SOURCES: new Proxy({}, {
    get: (_target, key) => (typeof key === 'string' ? key : undefined),
    ownKeys: () => [],
  }),
}));

vi.mock('expo-audio', () => ({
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

// The real manifest decides the clips of each line. Every clip is "available" in this test.
vi.mock('./zaganCueLine', async () => {
  const real = await vi.importActual<typeof import('./zaganCueLine')>('./zaganCueLine');
  return { zaganCueClips: (line: string, manifest: never) => real.zaganCueClips(line, manifest, new Set(Object.keys((manifest as { clips: object }).clips))) };
});

const { CUE_DRAIN_MS, playRoutineCue, stopRoutineCue } = await import('./routineCuePlayer');
const { cueDuckGain } = await import('@/audio/cueDuck');

const HARD = 'Hard spin. 4 minutes. Hard, not a sprint. Pace yourself.'; // name, dose, say
const EASY = 'Easy spin. 3 minutes.'; // name, dose
const BURPEES = 'Hard burpees. 30 seconds. Steady rhythm.';

async function flush(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

function finish(player: FakePlayer | undefined, duration = 1.4): void {
  player?.listener?.({ didJustFinish: true, duration, currentTime: duration });
}

beforeEach(() => {
  vi.useFakeTimers();
  created.length = 0;
});

afterEach(() => {
  stopRoutineCue();
  vi.useRealTimers();
});

describe('guided routines cue player', () => {
  it('keeps the iOS audio session up so the end of a clip is not flushed', async () => {
    expect(playRoutineCue(HARD)).toBe(true);
    await flush();
    expect(created).toHaveLength(1);
    expect(created[0]?.id).toBe('name-hard-spin');
    expect(created[0]?.options).toMatchObject({ keepAudioSessionActive: true });
    expect(created[0]?.played).toBe(true);
  });

  it('plays the clips of a line in order, each starting after the one before has finished', async () => {
    playRoutineCue(HARD);
    await flush();
    finish(created[0]);
    await flush();
    finish(created[1]);
    await flush();
    expect(created.map((player) => player.id)).toEqual(['name-hard-spin', 'dose-4-minutes', 'say-hard-not-a-sprint-pace-yourself']);
    expect(created.every((player) => player.played)).toBe(true);
    expect(created.every((player) => (player.options as { keepAudioSessionActive: boolean }).keepAudioSessionActive)).toBe(true);
  });

  it('lets a finished clip drain before it is paused and removed, and the music comes back after the last one', async () => {
    playRoutineCue(EASY);
    await flush();
    expect(cueDuckGain()).toBe(0.3);
    const [name] = created;
    finish(name);
    await flush();
    // The name is not torn down at didJustFinish.
    expect(name?.paused).toBe(false);
    expect(name?.removed).toBe(false);
    const dose = created[1];
    finish(dose);
    expect(dose?.paused).toBe(false);
    expect(dose?.removed).toBe(false);
    expect(cueDuckGain()).toBe(0.3);
    await vi.advanceTimersByTimeAsync(CUE_DRAIN_MS - 10);
    expect(dose?.removed).toBe(false);
    expect(cueDuckGain()).toBe(0.3);
    await vi.advanceTimersByTimeAsync(20);
    expect(name?.removed).toBe(true);
    expect(dose?.paused).toBe(true);
    expect(dose?.removed).toBe(true);
    expect(cueDuckGain()).toBe(1);
  });

  it('does not cut a line off when the next one arrives; it plays straight after the last clip', async () => {
    playRoutineCue(EASY);
    await flush();
    const name = created[0];
    expect(playRoutineCue(BURPEES)).toBe(true);
    await flush();
    expect(created).toHaveLength(1);
    expect(name?.paused).toBe(false);
    finish(name);
    await flush();
    finish(created[1]);
    await flush();
    expect(created.map((player) => player.id)).toEqual(['name-easy-spin', 'dose-3-minutes', 'name-hard-burpees']);
    expect(created[2]?.played).toBe(true);
    expect(created[1]?.removed).toBe(false);
    await vi.advanceTimersByTimeAsync(CUE_DRAIN_MS + 10);
    expect(created[1]?.removed).toBe(true);
    expect(created[2]?.removed).toBe(false);
    expect(cueDuckGain()).toBe(0.3);
  });

  it('keeps only the newest waiting line', async () => {
    playRoutineCue(EASY);
    await flush();
    playRoutineCue(HARD);
    playRoutineCue(BURPEES);
    finish(created[0]);
    await flush();
    finish(created[1]);
    await flush();
    expect(created.map((player) => player.id).slice(2)).toEqual(['name-hard-burpees']);
  });

  it('waits for a clip that is still loading too', async () => {
    playRoutineCue(EASY);
    playRoutineCue(BURPEES);
    await flush();
    expect(created.map((player) => player.id)).toEqual(['name-easy-spin']);
  });

  it('still cuts the old line at once for Skip and Back, and plays the new one', async () => {
    playRoutineCue(HARD);
    await flush();
    const old = created[0];
    expect(playRoutineCue(BURPEES, { cut: true })).toBe(true);
    expect(old?.paused).toBe(true);
    expect(old?.removed).toBe(true);
    await flush();
    expect(created.map((player) => player.id)).toEqual(['name-hard-spin', 'name-hard-burpees']);
    expect(created[1]?.played).toBe(true);
  });

  it('stops at once, drops the waiting line and restores the music for Stop or leaving', async () => {
    playRoutineCue(EASY);
    await flush();
    playRoutineCue(HARD);
    stopRoutineCue();
    expect(created[0]?.paused).toBe(true);
    expect(created[0]?.removed).toBe(true);
    expect(cueDuckGain()).toBe(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(created).toHaveLength(1);
  });

  it('goes on to the next clip on the safety timer if iOS never reports the end', async () => {
    playRoutineCue(EASY);
    await flush();
    created[0]?.listener?.({ didJustFinish: false, duration: 1.4, currentTime: 0 });
    await vi.advanceTimersByTimeAsync(1_400 + 400 + 10);
    await flush();
    expect(created.map((player) => player.id)).toEqual(['name-easy-spin', 'dose-3-minutes']);
    created[1]?.listener?.({ didJustFinish: false, duration: 1.5, currentTime: 0 });
    await vi.advanceTimersByTimeAsync(1_500 + 400 + CUE_DRAIN_MS + 20);
    expect(created.every((player) => player.removed)).toBe(true);
    expect(cueDuckGain()).toBe(1);
  });

  it('returns false for a line with no clip so expo-speech can say it', () => {
    expect(playRoutineCue('Not a real move. 3 reps.')).toBe(false);
  });
});

describe('guided routines voice in the player', () => {
  const player = readFileSync('src/features/routines/RoutinePlayer.tsx', 'utf8');

  it('queues a new cue behind the one being said, and cuts only for Skip and Back', () => {
    expect(player).toContain('playRoutineCue(line, { cut })');
    expect(player).not.toMatch(/function talk\(line: string\) \{\s*stopRoutineCue\(\);/);
    expect(player).not.toContain('return () => stopTalk();\n  }, [player.index');
    expect(player.match(/cutNext\.current = true/g)).toHaveLength(4);
  });

  it('stops the voice when the session ends, the switch goes off, or the screen closes', () => {
    expect(player).toContain("if (!speechOn || player.phase === 'done') {");
    expect(player).toContain('stopTalk();');
  });
});
