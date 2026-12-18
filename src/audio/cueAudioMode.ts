/**
 * The one iOS audio session setup for the spoken Zagan cues and the breathing music.
 *
 * Both used to configure the session on their own. With no music, the session was never configured and the
 * cues played under whatever category the app happened to have. With music, the music's setAudioModeAsync landed
 * a few milliseconds after the first cue had started, changing the category under a clip that was already playing.
 * The cues now set the same mode, once, before their first clip, so nothing changes the session mid-clip.
 * shouldPlayInBackground matters too: expo-audio pauses every player when the app goes to the background unless it
 * is true, which silences a clip mid-sentence if the phone locks during a run.
 *
 * Meditation music claims the session with `doNotMix` so iOS will show Lock Screen controls. While that claim
 * is held, a cue does not switch the session back to `mixWithOthers`. When the music releases the claim, the
 * cue mode is restored, and the next cue sets it again if that restore did not land.
 */
export type CueAudioMode = {
  playsInSilentMode: boolean;
  interruptionMode: 'mixWithOthers' | 'doNotMix';
  allowsRecording: boolean;
  shouldPlayInBackground: boolean;
};

type AudioModule = {
  setAudioModeAsync(mode: CueAudioMode): Promise<void>;
  setIsAudioActiveAsync?(active: boolean): Promise<void>;
};

let ready: Promise<void> | null = null;
let tail: Promise<void> = Promise.resolve();
let claim = 0;
let owns = false;
let released = 0;

function enqueue(task: () => Promise<void>): Promise<void> {
  const run = tail.then(task, task);
  tail = run.then(() => undefined, () => undefined);
  return run;
}

export function cueAudioMode(shouldPlayInBackground: boolean): CueAudioMode {
  return {
    playsInSilentMode: true,
    // Leaves other apps' audio alone. Spoken cues keep this mode.
    interruptionMode: 'mixWithOthers',
    allowsRecording: false,
    shouldPlayInBackground,
  };
}

/** Exclusive playback. Lock Screen and Control Centre controls need this, not `mixWithOthers`. */
export function meditationAudioMode(): CueAudioMode {
  return {
    playsInSilentMode: true,
    interruptionMode: 'doNotMix',
    allowsRecording: false,
    shouldPlayInBackground: true,
  };
}

/** The track that is about to play owns the session until it is released. */
export function claimMeditationAudioSession(): number {
  owns = true;
  claim += 1;
  return claim;
}

export function meditationOwnsAudioSession(): boolean {
  return owns;
}

/** Sets the session mode once per app run. A failure is not remembered, so the next cue tries again. */
export function ensureCueAudioMode(audio: AudioModule, shouldPlayInBackground: boolean): Promise<void> {
  if (owns) return Promise.resolve();
  if (!ready) {
    const mode = cueAudioMode(shouldPlayInBackground);
    ready = enqueue(async () => {
      if (owns) return;
      try {
        await audio.setAudioModeAsync(mode);
      } catch {
        ready = null;
      }
    });
  }
  return ready;
}

/** Applies the meditation session if this claim is still the current one. */
export function applyMeditationAudioMode(audio: AudioModule, token: number): Promise<void> {
  return enqueue(async () => {
    if (!owns || claim !== token) return;
    await audio.setAudioModeAsync(meditationAudioMode());
  });
}

/**
 * Gives the session back to the cue mode.
 * A newer claim, or a second release of the same claim, does nothing.
 * Deactivation is skipped when a spoken clip is still using the session.
 */
export function releaseMeditationAudioSession(
  audio: AudioModule,
  cuePlaysInBackground: boolean,
  token: number,
  shouldDeactivate: () => boolean,
): Promise<void> {
  if (token === 0 || token !== claim || token === released) return Promise.resolve();
  released = token;
  owns = false;
  const mode = cueAudioMode(cuePlaysInBackground);
  return enqueue(async () => {
    if (owns || claim !== token) return;
    // A clip that is still speaking keeps the session it started with.
    // The next cue sets mixWithOthers again, before its own clip.
    if (!shouldDeactivate()) {
      ready = null;
      return;
    }
    try {
      await audio.setAudioModeAsync(mode);
      ready = Promise.resolve();
    } catch {
      ready = null;
      return;
    }
    if (owns || claim !== token || !shouldDeactivate()) return;
    if (!audio.setIsAudioActiveAsync) return;
    try {
      await audio.setIsAudioActiveAsync(false);
    } catch {
      // Already inactive.
    }
  });
}

/** For tests. */
export function resetCueAudioMode(): void {
  ready = null;
  owns = false;
  claim = 0;
  released = 0;
  tail = Promise.resolve();
}
