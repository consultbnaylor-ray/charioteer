import { describe, expect, it } from 'vitest';

import { ROUTINE_CATALOGUE, findRoutineSession, playableSteps, spokenCue } from './catalogue';
import manifest from './zaganCueManifest.json';
import { zaganCueClips } from './zaganCueLine';

const available = new Set(Object.keys(manifest.clips));
const line = 'Bicep curls. Set 1 of 2. 10 to 12 reps.';

describe('zagan cue lines', () => {
  it('plays a recorded line as clips in order', () => {
    expect(zaganCueClips(line, manifest, available)).toEqual([
      'name-bicep-curls',
      'set-1-of-2',
      'dose-10-to-12-reps',
    ]);
  });

  it('falls back to the phone voice when any part has no clip', () => {
    expect(zaganCueClips(line, manifest, new Set(['name-bicep-curls']))).toBeNull();
    expect(zaganCueClips('Not a real move. 3 reps.', manifest, available)).toBeNull();
  });

  it('resolves the spoken line for a catalogue set', () => {
    const session = findRoutineSession(ROUTINE_CATALOGUE, 'build-arm-muscle', 'beginner', 1);
    const step = session ? playableSteps(session)[0] : null;
    expect(step ? spokenCue(step) : '').toBe(line);
    expect(step ? zaganCueClips(spokenCue(step), manifest, available) : null).toHaveLength(3);
  });
});
