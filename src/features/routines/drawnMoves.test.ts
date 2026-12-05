import { describe, expect, it } from 'vitest';

import { ROUTINE_CATALOGUE } from './catalogue';
import { DUMBBELL_SQUAT_SAFETY } from './copy';
import { DRAWN_MOVES, drawnLift, dumbbellSquatJoints, squatJoints } from './drawnMoves';

describe('drawn moves', () => {
  it('covers the catalogue moves that have no clip in the pack', () => {
    expect([...DRAWN_MOVES]).toEqual(['squat', 'dumbbell-squat', 'reverse-lunge', 'calf-raise', 'wall-sit', 'high-knees']);
  });

  it('sits the squat hips back, with the knee over the foot and the chest up', () => {
    const stand = squatJoints(0);
    const bottom = squatJoints(1);
    expect(bottom.hip.x).toBeGreaterThan(bottom.knee.x + 40);
    expect(bottom.knee.x).toBeGreaterThan(bottom.toe.x);
    expect(bottom.knee.x).toBeLessThan(bottom.heel.x);
    expect(bottom.hip.y).toBeGreaterThan(stand.hip.y + 40);
    expect(bottom.shoulder.y).toBeLessThan(bottom.hip.y - 70);
    expect(stand.hip.y).toBeLessThan(stand.knee.y);
    const held = dumbbellSquatJoints(1);
    expect(held.hand.y).toBeGreaterThan(held.shoulder.y + 40);
    expect(held.hand.x).toBeGreaterThan(held.shoulder.x);
    expect(held.hip.x).toBeGreaterThan(held.knee.x + 40);
    const named = ROUTINE_CATALOGUE.exercises.find((item) => item.id === 'dumbbell-squat');
    expect(named?.cues).toContain(DUMBBELL_SQUAT_SAFETY);
  });

  it('holds the key frame when motion is reduced', () => {
    expect(drawnLift(0, true)).toBe(1);
    expect(drawnLift(40, true)).toBe(1);
    expect(drawnLift(0, false)).toBe(0);
    expect(drawnLift(48, false)).toBeCloseTo(1, 5);
  });
});
