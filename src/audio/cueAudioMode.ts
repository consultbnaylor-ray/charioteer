/**
 * The one iOS audio session setup for the spoken Zagan cues and the breathing music.
 *
 * Both used to configure the session on their own. With no music, the session was never configured and the
 * cues played under whatever category the app happened to have. With music, the music's setAudioModeAsync landed
 * a few milliseconds after the first cue had started, changing the category under a clip that was already playing.
 * The cues now set the same mode, once, before their first clip, so nothing changes the session mid-clip.
 * shouldPlayInBackground matters too: expo-audio pauses every player when the app goes to the background unless it
 * is true, which silences a clip mid-sentence if the phone locks during a run.
 */
export type CueAudioMode = {
  playsInSilentMode: boolean;
  interruptionMode: 'mixWithOthers';
  allowsRecording: boolean;
  shouldPlayInBackground: boolean;
};

type AudioModule = { setAudioModeAsync(mode: CueAudioMode): Promise<void> };

let ready: Promise<void> | null = null;

export function cueAudioMode(shouldPlayInBackground: boolean): CueAudioMode {
  return {
    playsInSilentMode: true,
    // Leaves other apps' audio alone.
    interruptionMode: 'mixWithOthers',
    allowsRecording: false,
    shouldPlayInBackground,
  };
}

/** Sets the session mode once per app run. A failure is not remembered, so the next cue tries again. */
export function ensureCueAudioMode(audio: AudioModule, shouldPlayInBackground: boolean): Promise<void> {
  if (!ready) {
    ready = audio.setAudioModeAsync(cueAudioMode(shouldPlayInBackground)).catch(() => {
      ready = null;
    });
  }
  return ready;
}

/** For tests. */
export function resetCueAudioMode(): void {
  ready = null;
}
