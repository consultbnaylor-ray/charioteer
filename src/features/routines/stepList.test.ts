import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { spokenDose, stepLabel } from './stepList';

describe('preview step list', () => {
  it('reads a row as a numbered step', () => {
    expect(spokenDose('1 min')).toBe('1 minute');
    expect(spokenDose('30 s')).toBe('30 seconds');
    expect(spokenDose('8–12')).toBe('8 to 12');
    expect(spokenDose('2 × 8–12')).toBe('2 sets of 8 to 12');
    expect(stepLabel(0, 4, 'March on the spot', '1 min')).toBe('Step 1 of 4, March on the spot, 1 minute');
  });

  it('uses a list on the warm-up and the session preview, and keeps the start button', () => {
    const player = readFileSync('src/features/routines/RoutinePlayer.tsx', 'utf8');
    const browse = readFileSync('src/features/routines/RoutineBrowse.tsx', 'utf8');
    expect(player).toContain('<StepList rows={moves} />');
    expect(player).toContain('action="Start session"');
    expect(browse).toContain('<StepList');
    expect(browse).toContain('label="Start Warm-up"');
    expect(readFileSync('src/features/routines/StepList.tsx', 'utf8')).toContain('accessibilityRole="list"');
  });
});