import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * An unattended Wim Hof run, end to end: the real plan, the real "what to say at this step" rule, the real cue
 * player, and a fake expo-audio that plays each clip for its true length and notices any pause, stop or unload
 * that lands before the clip has ended. Time is fake, so a whole 11-15 minute session runs in a moment.
 */

type Listener = (status: { didJustFinish: boolean; duration: number; currentTime?: number; playing?: boolean }) => void;

const LOAD_LATENCY_MS = 150;
const DURATIONS: Record<string, number> = {};

type Heard = { id: string; startedAt: number; durationMs: number; heardMs: number; cutAtMs: number | null; endedAt: number | null };
const heard: Heard[] = [];
const players: FakePlayer[] = [];

class FakePlayer {
  id: string;
  loop = true;
  volume = 0;
  listener: Listener | null = null;
  record: Heard;
  playing = false;
  finished = false;
  removed = false;
  private resumedAt = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private loaded = false;

  constructor(id: string) {
    this.id = id;
    this.record = { id, startedAt: -1, durationMs: DURATIONS[id], heardMs: 0, cutAtMs: null, endedAt: null };
    heard.push(this.record);
    players.push(this);
    setTimeout(() => {
      this.loaded = true;
      this.emit(false);
    }, 0);
  }

  private emit(didJustFinish: boolean): void {
    this.listener?.({
      didJustFinish,
      duration: this.loaded ? this.record.durationMs / 1000 : 0,
      currentTime: this.position() / 1000,
      playing: this.playing,
    });
  }

  private position(): number {
    return this.record.heardMs + (this.playing ? Math.max(0, Date.now() - this.resumedAt) : 0);
  }

  private clearTimers(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }

  play(): void {
    if (this.playing || this.finished) return;
    const firstPlay = this.record.startedAt < 0;
    if (firstPlay) this.record.startedAt = Date.now();
    const latency = firstPlay ? LOAD_LATENCY_MS : 0;
    this.playing = true;
    this.resumedAt = Date.now() + latency;
    const left = this.record.durationMs - this.record.heardMs;
    this.timers.push(setTimeout(() => this.emit(false), latency));
    for (let at = 500; at < left + latency; at += 500) this.timers.push(setTimeout(() => this.emit(false), at));
    this.timers.push(
      setTimeout(() => {
        this.record.heardMs = this.record.durationMs;
        this.playing = false;
        this.finished = true;
        this.record.endedAt = Date.now();
        this.emit(true);
      }, left + latency),
    );
  }

  /** What the cue player calls to stop or release a clip. A cut is recorded if the clip had not ended. */
  pause(): void {
    if (this.finished || !this.playing) return;
    this.cut();
  }

  remove(): void {
    this.removed = true;
    if (!this.finished && this.playing) this.cut();
    this.clearTimers();
  }

  private cut(): void {
    this.record.heardMs = Math.min(this.record.durationMs, this.position());
    this.record.cutAtMs = this.record.heardMs;
    this.playing = false;
    this.clearTimers();
  }

  /** Something outside the app pauses the clip: an interruption, or the app going to the background. */
  outsidePause(): void {
    if (!this.playing) return;
    this.record.heardMs = Math.min(this.record.durationMs, this.position());
    this.playing = false;
    this.clearTimers();
    this.emit(false);
  }

  addListener(_event: string, listener: Listener) {
    this.listener = listener;
    return { remove: () => { this.listener = null; } };
  }
}

vi.mock('@/audio/wimHofCueSources', () => ({
  WIM_HOF_CUE_SOURCES: new Proxy({}, { get: (_target, key) => (typeof key === 'string' ? key : undefined) }),
}));
vi.mock('@/activity/speakLine', () => ({ TESTFLIGHT_SPEECH_ON: true }));
vi.mock('expo-audio', () => ({
  setAudioModeAsync: async () => undefined,
  createAudioPlayer: (source: string) => new FakePlayer(source),
}));

const { WIM_HOF_CUES } = await import('@/domain/wimHofCues');
const { buildWimHofPlan, endEmptyHold, wimHofAt, wimHofLineForStep, wimHofTotalMs } = await import('@/domain/wimHof');
const { clearCueTrace, cueTrace, playCue, stopCue } = await import('@/audio/wimHofCuePlayer');
const { wimHofCueForLine } = await import('@/domain/wimHofCues');
for (const cue of WIM_HOF_CUES) DURATIONS[cue.id] = cue.durationMs;

type Tap = { round: number; afterMs: number };

/**
 * Runs the screen's 50 ms tick over a whole session, the same way the screen does: when the step index changes,
 * ask what to say and play it. `holdMs` is how long the user stays in each empty-lungs hold before tapping Breathe in
 * (null for no tap, so the 3 minute cap is reached). Returns the timeline.
 */
async function run(rounds: 3 | 4, holdMs: (number | null)[], hook?: (nowMs: number) => void) {
  let holds: number[] = [];
  let plan = buildWimHofPlan(rounds, holds);
  let tapped = false;
  let lastIndex = -1;
  const started = Date.now();
  const spoken: { atMs: number; line: string }[] = [];
  const total = wimHofTotalMs(buildWimHofPlan(rounds, []));
  for (;;) {
    await vi.advanceTimersByTimeAsync(50);
    const at = Date.now() - started;
    hook?.(at);
    const position = wimHofAt(plan, at);
    if (position.done) {
      spoken.push({ atMs: at, line: 'DONE' });
      playCue('All rounds done. Breathe normally.');
      break;
    }
    // The user taps Breathe in after their chosen hold. A tap is an explicit stop, as on the screen.
    if (position.step.kind === 'emptyHold') {
      const wanted = holdMs[position.step.round - 1];
      if (wanted != null && position.stepElapsedMs >= wanted) {
        const next = endEmptyHold(plan, holds, at);
        if (next) {
          tapped = true;
          holds = next;
          plan = buildWimHofPlan(rounds, holds);
          stopCue('user');
          continue;
        }
      }
    }
    const afterTap = wimHofAt(plan, at);
    if (afterTap.index !== lastIndex) {
      const previous = lastIndex >= 0 ? plan[lastIndex] : undefined;
      lastIndex = afterTap.index;
      const { line } = wimHofLineForStep(afterTap.step, previous, tapped, rounds);
      if (afterTap.step.kind === 'bigIn') tapped = false;
      if (line) {
        spoken.push({ atMs: at, line });
        expect(wimHofCueForLine(line), line).not.toBeNull();
        playCue(line);
      }
    }
    if (at > total + 5_000) throw new Error('session never finished');
  }
  await vi.advanceTimersByTimeAsync(10_000);
  return spoken;
}

beforeEach(() => {
  vi.useFakeTimers();
  heard.length = 0;
  players.length = 0;
  clearCueTrace();
});

afterEach(() => {
  stopCue('leave');
  vi.useRealTimers();
});

function timeline(): string {
  return heard
    .map((h) => `${h.id}: started ${h.startedAt}, length ${h.durationMs} ms, heard ${Math.round(h.heardMs)} ms, ${h.cutAtMs == null ? 'to the end' : `CUT at ${Math.round(h.cutAtMs)} ms`}`)
    .join('\n');
}

describe('an unattended Wim Hof run', () => {
  for (const rounds of [3, 4] as const) {
    it(`speaks every line of a ${rounds}-round run to its end, with no stop or unload before a clip's end`, async () => {
      const spoken = await run(rounds, Array.from({ length: rounds }, () => 60_000));
      const cut = heard.filter((h) => h.cutAtMs != null);
      expect(cut, timeline()).toEqual([]);
      // Every line the screen asked for was played, once each, none dropped or doubled.
      expect(heard.map((h) => h.id)).toHaveLength(spoken.length);
      expect(heard.every((h) => h.endedAt != null && h.heardMs === h.durationMs), timeline()).toBe(true);
      // Nothing called stopCue, and the player never had to resume or fall back on its safety timer.
      expect(cueTrace().filter((e) => e.event === 'stop'), JSON.stringify(cueTrace())).toEqual([]);
      expect(cueTrace().filter((e) => e.event === 'outside-pause' || e.event === 'safety')).toEqual([]);
      // 6 lines per round (get-ready, hold, big breath in, hold 15, breathe out) plus the finish.
      expect(spoken).toHaveLength(rounds * 5 + 1);
    });
  }

  it('also speaks everything through when the user waits for the 3 minute cap', async () => {
    const spoken = await run(3, [null, null, null]);
    expect(heard.filter((h) => h.cutAtMs != null), timeline()).toEqual([]);
    expect(heard.map((h) => h.id)).toContain('cap');
    expect(spoken.some((s) => s.line.startsWith('Three minutes'))).toBe(true);
    expect(cueTrace().filter((e) => e.event === 'stop')).toEqual([]);
  });

  it('plays a line that comes early after the clip still speaking, and never cuts the first one', async () => {
    // A user who taps Breathe in 1 s after the hold starts: the new line follows the unfinished hold line.
    await run(3, [1_000, 1_000, 1_000]);
    const stops = cueTrace().filter((e) => e.event === 'stop');
    // Only the three explicit Breathe in taps stopped anything.
    expect(stops.every((e) => e.reason === 'user')).toBe(true);
    expect(stops.length).toBeLessThanOrEqual(3);
    const automaticCuts = heard.filter((h) => h.cutAtMs != null).length;
    expect(automaticCuts).toBeLessThanOrEqual(stops.length);
  });

  it('carries a clip on from where it stopped when something outside the app pauses it mid-sentence', async () => {
    let paused = 0;
    await run(3, [60_000, 60_000, 60_000], () => {
      // Pause whichever clip is playing, a second in, every time one has played for about a second.
      for (const player of players) {
        if (player.playing && player.record.heardMs === 0 && Date.now() - player.record.startedAt > LOAD_LATENCY_MS + 1_000) {
          player.outsidePause();
          paused += 1;
        }
      }
    });
    expect(paused).toBeGreaterThan(0);
    expect(heard.filter((h) => h.cutAtMs != null), timeline()).toEqual([]);
    expect(heard.every((h) => h.endedAt != null && h.heardMs === h.durationMs), timeline()).toBe(true);
    expect(cueTrace().some((e) => e.event === 'resume')).toBe(true);
  });
});
