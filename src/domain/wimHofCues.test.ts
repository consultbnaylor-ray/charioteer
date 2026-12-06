import { existsSync, readFileSync, statSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';

import { CUE_DUCK_GAIN, cueDuckGain, setCueDuck } from '@/audio/cueDuck';
import { WIM_HOF_ROUND_CHOICES, buildWimHofPlan, wimHofSpokenLine } from '@/domain/wimHof';
import {
  WIM_HOF_CUES,
  allWimHofSpokenLines,
  wimHofCueForLine,
} from '@/domain/wimHofCues';

/** Duration in ms from the m4a's mvhd box. */
function m4aDurationMs(path: string): number {
  const buf = readFileSync(path);
  const at = buf.indexOf('mvhd');
  if (at < 0) throw new Error(`${path} has no mvhd box`);
  const version = buf[at + 4];
  const timescale = version === 1 ? buf.readUInt32BE(at + 4 + 4 + 16) : buf.readUInt32BE(at + 4 + 4 + 8);
  const duration = version === 1 ? Number(buf.readBigUInt64BE(at + 4 + 4 + 20)) : buf.readUInt32BE(at + 4 + 4 + 12);
  return (duration / timescale) * 1000;
}

/** Every step that speaks lasts at least its clip plus this, so a clip that starts a little late still finishes inside its step. */
const START_MARGIN_MS = 400;

afterEach(() => {
  setCueDuck(false);
});

describe('Wim Hof Zagan cues', () => {
  it('records every distinct spoken line, including cap, done, and both round counts', () => {
    const lines = allWimHofSpokenLines();
    expect(lines).toHaveLength(13);
    expect(WIM_HOF_CUES).toHaveLength(13);
    expect(new Set(WIM_HOF_CUES.map((cue) => cue.id)).size).toBe(13);
    expect(new Set(WIM_HOF_CUES.map((cue) => cue.text)).size).toBe(13);
    for (const line of lines) {
      expect(wimHofCueForLine(line)?.text).toBe(line);
    }
    expect(wimHofCueForLine('not a cue')).toBeNull();
    expect(lines).toEqual(expect.arrayContaining([
      'Round 1 of 3. Thirty deep breaths. In through the nose, out through the mouth.',
      'Round 1 of 4. Thirty deep breaths. In through the nose, out through the mouth.',
      'Round 2 of 3. Thirty more breaths.',
      'Round 3 of 3. Thirty more breaths.',
      'Round 2 of 4. Thirty more breaths.',
      'Round 3 of 4. Thirty more breaths.',
      'Round 4 of 4. Thirty more breaths.',
      'Breathe out and hold, lungs empty. Tap Breathe in when you need to.',
      'Big breath in. Fill right up.',
      'Hold for 15 seconds.',
      'Breathe out.',
      'Three minutes. Breathe in now, gently.',
      'All rounds done. Breathe normally.',
    ]));
  });

  it('bundles a small m4a for every cue and lists it in the Metro sources file', () => {
    const sources = readFileSync('src/audio/wimHofCueSources.ts', 'utf8');
    let total = 0;
    for (const cue of WIM_HOF_CUES) {
      const path = `assets/audio/wimhof-zagan/${cue.file}`;
      expect(existsSync(path)).toBe(true);
      const size = statSync(path).size;
      expect(size).toBeGreaterThan(2_000);
      expect(size).toBeLessThan(200_000);
      total += size;
      expect(cue.file).toBe(`${cue.id}.m4a`);
      expect(sources).toContain(`require('../../assets/audio/wimhof-zagan/${cue.file}')`);
    }
    expect(total).toBeLessThan(1024 * 1024);
  });

  it('knows each clip\'s real length', () => {
    for (const cue of WIM_HOF_CUES) {
      expect(Math.abs(m4aDurationMs(`assets/audio/wimhof-zagan/${cue.file}`) - cue.durationMs)).toBeLessThan(25);
    }
  });

  it('gives every spoken step long enough for its clip to finish before the next step begins', () => {
    for (const rounds of WIM_HOF_ROUND_CHOICES) {
      const plan = buildWimHofPlan(rounds, Array.from({ length: rounds }, () => 60_000));
      for (const step of plan) {
        const line = wimHofSpokenLine(step, rounds);
        if (!line) continue;
        const cue = wimHofCueForLine(line);
        expect(cue).not.toBeNull();
        // The empty-lungs hold is ended by the user's tap, which stops the line on purpose.
        if (step.open) continue;
        expect(step.ms, `${cue!.id} in round ${step.round}`).toBeGreaterThanOrEqual(cue!.durationMs + START_MARGIN_MS);
      }
    }
  });

  it('plays the bundled clip through speakIfGated, still gated, and falls back to expo-speech', () => {
    const speech = readFileSync('src/activity/speakLine.ts', 'utf8');
    const screen = readFileSync('src/ui/WimHofBreathing.tsx', 'utf8');
    const player = readFileSync('src/audio/wimHofCuePlayer.ts', 'utf8');
    const music = readFileSync('src/audio/meditationMusic.ts', 'utf8');
    expect(screen).toContain('speakIfGated');
    expect(screen).toContain('stopSpeaking');
    expect(speech).toContain("APP_STORE_SPEECH_DUCK_GATE_PASSED = false");
    expect(speech).toContain("if (!spoken || !TESTFLIGHT_SPEECH_ON) return");
    expect(speech).toContain("import('@/audio/wimHofCuePlayer')");
    expect(speech).toContain('useApplicationAudioSession: false');
    expect(speech).not.toContain('setAudioModeAsync');
    const speakBody = speech.slice(speech.indexOf('export function speakIfGated'));
    expect(speakBody.indexOf('if (!spoken || !TESTFLIGHT_SPEECH_ON) return')).toBeLessThan(speakBody.indexOf("import('@/audio/wimHofCuePlayer')"));
    expect(speakBody.indexOf('if (cues.playCue(text)) return')).toBeLessThan(speakBody.indexOf('speakWithExpoSpeech(text)'));
    expect(player).toContain("import('expo-audio')");
    expect(player).toContain('setCueDuck(true)');
    expect(player).toContain('setCueDuck(false)');
    expect(player).toContain('didJustFinish');
    expect(player).toContain('keepAudioSessionActive: true');
    expect(music).toContain('cueDuckGain()');
    expect(music).toContain('onCueDuckChange');
    expect(readFileSync('supabase/functions/_shared/voice.ts', 'utf8')).toContain("voice: 'leo'");
    expect(readFileSync('src/domain/voiceFlag.ts', 'utf8')).toContain('export const VOICE_ENABLED = false');
  });

  it('ducks meditation music to 0.3 while a cue plays, then restores it', () => {
    expect(CUE_DUCK_GAIN).toBe(0.3);
    expect(cueDuckGain()).toBe(1);
    setCueDuck(true);
    expect(cueDuckGain()).toBe(0.3);
    setCueDuck(true);
    expect(cueDuckGain()).toBe(0.3);
    setCueDuck(false);
    expect(cueDuckGain()).toBe(1);
  });
});
