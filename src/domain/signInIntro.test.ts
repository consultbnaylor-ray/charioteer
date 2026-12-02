import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const WHY_HEADING = 'Why IronFire?';
const WHY_BODY =
  'Iron is shaped by fire. The name stands for forging inner strength and discipline in the same way: through daily effort, when it would be easier to give in.';
const OLD_SIGN_IN_LINE = 'The Beginning is the Most Important Part of the Work';

describe('sign-in intro', () => {
  it('replaces the old sign-in line with the approved IronFire wording', () => {
    const signIn = readFileSync('src/app/sign-in.tsx', 'utf8');
    expect(signIn).toContain(WHY_HEADING);
    expect(signIn).toContain(WHY_BODY);
    expect(signIn).not.toContain(OLD_SIGN_IN_LINE);
    expect(signIn).toContain('For those stepping away from alcohol, or anyone simply wanting to boost their fitness and overall health.');
    expect(signIn).not.toContain('For anyone stepping away from alcohol, and anyone building a clearer, more meaningful life.');
    expect(signIn).toContain('title="Embrace the flames."');
    expect(signIn).not.toContain('Hold the reins');
    expect(signIn).toContain('intro={<WhyIronFire />}');
    expect(signIn).toContain('accessibilityRole="header"');
    expect(signIn).toContain('fontSize: 17 * size');
    expect(signIn).toContain('lineHeight: 22 * size');
    expect(signIn).toContain('fontSize: 15 * size');
    expect(signIn).toContain('lineHeight: 21 * size');
  });

  it('leaves sign-up on its own intro', () => {
    const signUp = readFileSync('src/app/sign-up.tsx', 'utf8');
    expect(signUp).not.toContain(OLD_SIGN_IN_LINE);
    expect(signUp).not.toContain(WHY_HEADING);
    expect(signUp).not.toContain('Hold the reins');
    expect(signUp).not.toContain('Embrace the flames');
    expect(signUp).toContain('title="Start where you are."');
  });

  it('uses Embrace the flames. as the wide rail tagline', () => {
    const rail = readFileSync('src/app/(main)/_layout.tsx', 'utf8');
    const onboarding = readFileSync('src/app/onboarding.tsx', 'utf8');
    expect(rail).toContain('>Embrace the flames.</T>');
    expect(rail).not.toContain('Hold the reins');
    expect(onboarding).not.toContain('Hold the reins');
    expect(onboarding).not.toContain('Embrace the flames');
  });
});
