import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  ROUTINE_CATALOGUE,
  daySummary,
  doseText,
  findRoutineSession,
  moveLine,
  parseRoutineCatalogue,
  spokenCue,
} from './catalogue';

const ARM_MOVES = ['knee-push-up', 'push-up', 'tricep-dip', 'diamond-push-up', 'arm-circle', 'plank-shoulder-tap'];

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return name.endsWith('.test.ts') ? [] : [full];
  });
}

describe('routine catalogue', () => {
  it('lists Arms, then Legs, then Home-gym HIIT', () => {
    expect(ROUTINE_CATALOGUE.programmes.map((programme) => programme.id)).toEqual(['arms', 'legs', 'home-gym-hiit']);
    expect(ROUTINE_CATALOGUE.programmes.map((programme) => programme.name)).toEqual(['Arms', 'Legs', 'Home-gym HIIT']);
    expect(ROUTINE_CATALOGUE.programmes.map((programme) => programme.sessionType)).toEqual(['strength', 'strength', 'hiit']);
    const arms = ROUTINE_CATALOGUE.programmes[0];
    const legs = ROUTINE_CATALOGUE.programmes[1];
    const hiit = ROUTINE_CATALOGUE.programmes[2];
    expect(arms?.levels.map((level) => level.id)).toEqual(['beginner', 'intermediate', 'advanced']);
    expect(legs?.levels.map((level) => level.id)).toEqual(['beginner']);
    expect(hiit?.levels.map((level) => level.id)).toEqual(['beginner']);
    expect(arms?.levels.map((level) => level.days.length)).toEqual([4, 3, 3]);
    expect(legs?.levels[0]?.days).toHaveLength(3);
    expect(hiit?.levels[0]?.days).toHaveLength(3);
    const ids = ROUTINE_CATALOGUE.exercises.map((exercise) => exercise.id);
    for (const id of ARM_MOVES) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const exercise of ROUTINE_CATALOGUE.exercises) {
      expect(exercise.animationKey).toBe(exercise.id);
      expect((exercise.defaultReps == null) !== (exercise.defaultSeconds == null)).toBe(true);
      expect(exercise.cues.length).toBeGreaterThan(0);
    }
    for (const programme of ROUTINE_CATALOGUE.programmes) {
      for (const level of programme.levels) {
        for (const day of level.days) {
          expect(day.moves.length).toBeGreaterThanOrEqual(3);
          for (const move of day.moves) {
            expect((move.reps == null) !== (move.seconds == null)).toBe(true);
            expect(ids).toContain(move.exerciseId);
          }
        }
      }
    }
  });

  it('uses an exercise default, and lets a day override it', () => {
    const session = findRoutineSession(ROUTINE_CATALOGUE, 'arms', 'beginner', 1);
    expect(session?.moves.map((move) => doseText(move))).toEqual(['x10', '20 s', '20 s', 'x8']);
    expect(session?.moves[0]).toMatchObject({ exerciseId: 'knee-push-up', reps: 10, seconds: null });
    expect(moveLine('Knee push-ups', { reps: 10, seconds: null })).toBe('Knee push-ups x10');
    expect(spokenCue('Arm circles', { reps: null, seconds: 20 })).toBe('Arm circles. 20 seconds.');
    expect(daySummary(['Squats x10', 'Glute bridges x10', 'Calf raises x12', 'Wall sit 20 s'])).toBe('Squats x10 · Glute bridges x10 · Calf raises x12 · +1');
    const timedSquat = findRoutineSession(ROUTINE_CATALOGUE, 'home-gym-hiit', 'beginner', 1);
    expect(timedSquat?.moves[1]).toMatchObject({ exerciseId: 'squat', reps: null, seconds: 20 });
    expect(findRoutineSession(ROUTINE_CATALOGUE, 'legs', 'advanced', 1)).toBeNull();
  });

  it('rejects a broken catalogue', () => {
    const broken = parseRoutineCatalogue({
      exercises: [
        { id: 'Knee Push', name: '', cues: [], defaultReps: 10, defaultSeconds: 20 },
        {
          id: 'squat',
          name: 'Squats',
          cues: ['Feet under you.'],
          defaultReps: 10,
          animation: 'not a key',
        },
      ],
      programmes: [
        {
          id: 'legs',
          name: 'Legs',
          blurb: 'Bodyweight legs. No kit.',
          sessionType: 'strength',
          levels: [
            {
              id: 'beginner',
              name: 'Easy',
              restSeconds: 20,
              days: [{ day: 2, moves: [{ exerciseId: 'missing' }] }],
            },
          ],
        },
      ],
    });
    expect(broken.ok).toBe(false);
    if (!broken.ok) {
      expect(broken.errors).toEqual(expect.arrayContaining([
        'exercises[0].id',
        'exercises[0].name',
        'exercises[0].cues',
        'exercises[0].default',
        'exercises[1].animation',
        'programmes[0].levels[0].name',
        'programmes[0].levels[0].days[0].day',
        'programmes[0].levels[0].days[0].moves[0].exerciseId',
      ]));
    }
  });

  it('stays behind the flag and does not write a workout', () => {
    expect(readFileSync('src/domain/guidedRoutinesFlag.ts', 'utf8')).toContain('export const GUIDED_ROUTINES_ENABLED = false');
    const workouts = readFileSync('src/app/(main)/workouts.tsx', 'utf8');
    expect(workouts).toContain('GUIDED_ROUTINES_ENABLED ?');
    expect(workouts).toContain('<GuidedRoutinesEntry');
    for (const route of ['routines.tsx', 'routine-level.tsx', 'routine-days.tsx', 'routine-preview.tsx', 'routine-play.tsx']) {
      const source = readFileSync(`src/app/(main)/${route}`, 'utf8');
      expect(source, route).toContain('if (!GUIDED_ROUTINES_ENABLED) return <Redirect href="/workouts" />');
    }
    const product = filesUnder('src/features/routines').map((file) => readFileSync(file, 'utf8')).join('\n');
    expect(product.toLowerCase()).not.toContain('calor');
    expect(product).not.toMatch(/healthkit|saveWorkout|HKWorkout|HKQuantity/i);
    expect(readFileSync('src/features/routines/RoutineBrowse.tsx', 'utf8')).toContain('Hint:');
  });
});
