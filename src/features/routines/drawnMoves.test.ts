import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { ROUTINE_CATALOGUE } from './catalogue';
import { COOL_DOWN_MOVES, DUMBBELL_SQUAT_SAFETY, WARM_UP_MOVES } from './copy';
import { DRAWN_MOVES, PREP_FIGURE, drawnCycle, drawnLift, drawnMoveSvg, dumbbellSquatJoints, floorFlySvg, isDrawnMove, squatJoints } from './drawnMoves';

describe('drawn moves', () => {
  it('covers the catalogue moves that have no clip in the pack', () => {
    expect(DRAWN_MOVES).toContain('squat');
    expect(DRAWN_MOVES).toContain('dumbbell-floor-fly');
    expect(DRAWN_MOVES).toContain('arm-circle');
  });

  it('fails when a catalogue exercise has no animation', () => {
    const loops = readFileSync('src/features/routines/formLoops.ts', 'utf8');
    const clips = new Set([...loops.matchAll(/'([a-z0-9-]+)': require/g)].map((match) => match[1]));
    const missing = ROUTINE_CATALOGUE.exercises
      .filter((exercise) => !clips.has(exercise.animationKey) && !isDrawnMove(exercise.animationKey))
      .map((exercise) => exercise.id);
    expect(missing).toEqual([]);
    expect(clips.has('arm-circle')).toBe(false);
    expect(clips.has('dumbbell-floor-fly')).toBe(false);
    expect(isDrawnMove('arm-circle')).toBe(true);
    expect(isDrawnMove('dumbbell-floor-fly')).toBe(true);
  });

  it('draws every warm-up and cool-down move', () => {
    for (const move of [...WARM_UP_MOVES, ...COOL_DOWN_MOVES]) {
      const id = PREP_FIGURE[move.name];
      expect(isDrawnMove(id), move.name).toBe(true);
      expect(drawnMoveSvg(id, 1, 0.25)).toContain('<svg');
    }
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
    expect(drawnCycle(0, true)).toBe(0.25);
    expect(drawnCycle(0, false)).toBe(0);
  });

  it('draws the floor fly lying down, with the knees bent up and the arms open', () => {
    const open = floorFlySvg(1);
    expect(open).toContain('M418.0 366.0 L348.0 254.0');
    expect(open).toContain('M36.0 372.0 L456.0 372.0');
    expect(open.match(/<circle /g)?.length).toBe(5);
  });
});
