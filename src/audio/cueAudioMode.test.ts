import { afterEach, describe, expect, it } from 'vitest';

import {
  applyMeditationAudioMode,
  claimMeditationAudioSession,
  cueAudioMode,
  ensureCueAudioMode,
  meditationAudioMode,
  meditationOwnsAudioSession,
  releaseMeditationAudioSession,
  resetCueAudioMode,
} from '@/audio/cueAudioMode';

type Mode = {
  playsInSilentMode: boolean;
  interruptionMode: string;
  allowsRecording: boolean;
  shouldPlayInBackground: boolean;
};

function fakeAudio() {
  const modes: Mode[] = [];
  const active: boolean[] = [];
  return {
    modes,
    active,
    setAudioModeAsync: async (mode: Mode) => {
      modes.push(mode);
    },
    setIsAudioActiveAsync: async (on: boolean) => {
      active.push(on);
    },
  };
}

afterEach(() => {
  resetCueAudioMode();
});

describe('cue audio mode', () => {
  it('keeps spoken cues on mixWithOthers and the background flag they were given', () => {
    expect(cueAudioMode(false)).toEqual({
      playsInSilentMode: true,
      interruptionMode: 'mixWithOthers',
      allowsRecording: false,
      shouldPlayInBackground: false,
    });
    expect(cueAudioMode(true).shouldPlayInBackground).toBe(true);
    expect(cueAudioMode(true).interruptionMode).toBe('mixWithOthers');
  });

  it('sets the cue session once, and does not switch it while meditation music owns it', async () => {
    const audio = fakeAudio();
    const first = ensureCueAudioMode(audio, false);
    const second = ensureCueAudioMode(audio, true);
    await first;
    await second;
    expect(audio.modes).toEqual([cueAudioMode(false)]);

    const token = claimMeditationAudioSession();
    expect(meditationOwnsAudioSession()).toBe(true);
    await ensureCueAudioMode(audio, true);
    await applyMeditationAudioMode(audio, token);
    expect(audio.modes.at(-1)).toEqual(meditationAudioMode());
    expect(meditationAudioMode()).toEqual({
      playsInSilentMode: true,
      interruptionMode: 'doNotMix',
      allowsRecording: false,
      shouldPlayInBackground: true,
    });

    await releaseMeditationAudioSession(audio, false, token, () => true);
    expect(meditationOwnsAudioSession()).toBe(false);
    expect(audio.modes.at(-1)).toEqual(cueAudioMode(false));
    expect(audio.active).toEqual([false]);

    const restored = audio.modes.length;
    await ensureCueAudioMode(audio, true);
    expect(audio.modes).toHaveLength(restored);
  });

  it('does not deactivate the session while a cue is still audible, and ignores a stale release', async () => {
    const audio = fakeAudio();
    const token = claimMeditationAudioSession();
    await applyMeditationAudioMode(audio, token);
    await releaseMeditationAudioSession(audio, true, token, () => false);
    expect(audio.active).toEqual([]);
    expect(audio.modes.at(-1)).toEqual(meditationAudioMode());
    await ensureCueAudioMode(audio, true);
    expect(audio.modes.at(-1)).toEqual(cueAudioMode(true));

    const next = claimMeditationAudioSession();
    const release = releaseMeditationAudioSession(audio, false, next, () => true);
    claimMeditationAudioSession();
    await release;
    expect(audio.active).toEqual([]);
    expect(meditationOwnsAudioSession()).toBe(true);
  });
});
