import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { guidedRoutinesEnabled } from '@/domain/guidedRoutinesFlag';

import {
  ROUTINE_CATALOGUE,
  daySummary,
  doseText,
  findRoutineSession,
  moveLine,
  parseRoutineCatalogue,
  playableSteps,
  setRounds,
  spokenCue,
  stepDose,
} from './catalogue';
import { MOVE_UP_LINE, ROUTINE_SAFETY, ROUTINE_SOURCE, WARM_UP_MOVES } from './copy';

const ARM_MOVES = ['knee-push-up', 'push-up', 'tricep-dip', 'diamond-push-up', 'arm-circle', 'plank-shoulder-tap'];

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return name.endsWith('.test.ts') ? [] : [full];
  });
}

function programme(id: string) {
  const found = ROUTINE_CATALOGUE.programmes.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found;
}

describe('routine catalogue', () => {
  it('lists the programmes in order, with the new ones after HIIT', () => {
    expect(ROUTINE_CATALOGUE.programmes.map((item) => item.id)).toEqual([
      'arms', 'legs', 'home-gym-hiit', 'build-arm-muscle', 'core', 'chest-shoulders',
    ]);
    expect(ROUTINE_CATALOGUE.programmes.map((item) => item.name)).toEqual([
      'Arms', 'Legs', 'Home-gym HIIT', 'Build arm muscle', 'Core', 'Chest and shoulders',
    ]);
    const arms = programme('arms');
    const legs = programme('legs');
    const hiit = programme('home-gym-hiit');
    expect(arms.levels.map((level) => level.id)).toEqual(['beginner', 'intermediate', 'advanced']);
    expect(legs.levels.map((level) => level.id)).toEqual(['beginner', 'intermediate', 'advanced']);
    expect(hiit.levels.map((level) => level.id)).toEqual(['beginner', 'intermediate', 'advanced']);
    expect(programme('build-arm-muscle').levels.map((level) => level.id)).toEqual(['beginner', 'intermediate', 'advanced']);
    expect(programme('core').levels.map((level) => level.id)).toEqual(['beginner', 'intermediate', 'advanced']);
    expect(programme('chest-shoulders').levels.map((level) => level.id)).toEqual(['beginner', 'intermediate', 'advanced']);
    expect(arms.levels.map((level) => level.days.length)).toEqual([3, 3, 3]);
    expect(arms.levels.map((level) => level.restSeconds)).toEqual([45, 45, 30]);
    const ids = ROUTINE_CATALOGUE.exercises.map((exercise) => exercise.id);
    for (const id of ARM_MOVES) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps beginner arms in the 8–12 range, on 3 days, with arm circles only in the warm-up', () => {
    const beginner = programme('arms').levels[0];
    expect(beginner?.schedule).toContain('not back to back');
    const workIds = beginner?.days.flatMap((day) => day.moves.map((move) => move.exerciseId)) ?? [];
    expect(workIds).not.toContain('arm-circle');
    expect(WARM_UP_MOVES.map((move) => move.name)).toContain('Arm circles');
    for (const day of beginner?.days ?? []) {
      for (const move of day.moves) {
        if (move.reps != null) {
          expect(move.reps).toBeGreaterThanOrEqual(8);
          expect(move.reps).toBeLessThanOrEqual(12);
        }
        expect(move.repsEach).toBeNull();
      }
    }
    const day = findRoutineSession(ROUTINE_CATALOGUE, 'arms', 'beginner', 1);
    expect(day?.moves.map((move) => doseText(move))).toEqual(['2 × 8–12', '2 × 10–12', '2 × 8–12', '20 s']);
    expect(playableSteps(day!).map((step) => step.exerciseId)).toEqual([
      'knee-push-up', 'bicep-curl', 'tricep-dip', 'knee-push-up', 'bicep-curl', 'tricep-dip', 'plank-shoulder-tap',
    ]);
    expect(moveLine('Knee push-ups', day!.moves[0]!)).toBe('Knee push-ups 2 × 8–12');
    expect(daySummary(['Squats 2 × 8–12', 'Glute bridges 2 × 8–12', 'Calf raises 2 × 8–12', 'Wall sit 20 s'])).toContain('+1');
  });

  it('rebuilds HIIT in three levels, and expands sets, rounds and pyramids', () => {
    const hiit = findRoutineSession(ROUTINE_CATALOGUE, 'home-gym-hiit', 'beginner', 1);
    expect(hiit?.level.restSeconds).toBe(40);
    expect(hiit?.day.cycleIntervals).toBe(8);
    expect(hiit?.moves.map((move) => move.exerciseId)).toEqual(['high-knees', 'squat', 'mountain-climber', 'jumping-jack']);
    const hiitSteps = playableSteps(hiit!);
    expect(hiitSteps).toHaveLength(8);
    expect(hiitSteps.map((step) => step.exerciseId)).toEqual([
      'high-knees', 'squat', 'mountain-climber', 'jumping-jack', 'high-knees', 'squat', 'mountain-climber', 'jumping-jack',
    ]);
    expect(hiitSteps.map((step) => `${step.roundIndex + 1}/${step.roundCount}`)).toEqual(['1/8', '2/8', '3/8', '4/8', '5/8', '6/8', '7/8', '8/8']);
    expect(hiitSteps.every((step) => step.seconds === 20)).toBe(true);

    const arms = findRoutineSession(ROUTINE_CATALOGUE, 'build-arm-muscle', 'beginner', 1);
    expect(arms?.level.restSeconds).toBe(60);
    expect(arms?.moves.map((move) => [move.exerciseId, move.sets, move.reps, move.repsMax])).toEqual([
      ['bicep-curl', 2, 10, 12],
      ['hammer-curl', 2, 10, 12],
      ['knee-push-up', 2, 8, 12],
      ['tricep-dip', 2, 8, 10],
      ['overhead-triceps-extension', 2, 10, 12],
    ]);
    expect(playableSteps(arms!)).toHaveLength(10);

    const core = findRoutineSession(ROUTINE_CATALOGUE, 'core', 'beginner', 1);
    expect(core?.level.rounds).toBe(2);
    expect(core?.level.restSeconds).toBe(30);
    expect(playableSteps(core!)).toHaveLength(10);
    expect(core?.moves[0]).toMatchObject({ exerciseId: 'mcgill-curl-up', reps: 6, holdSeconds: 8 });

    const pyramid = findRoutineSession(ROUTINE_CATALOGUE, 'core', 'intermediate', 1);
    expect(pyramid?.moves[0]?.repsEach).toEqual([6, 4, 2]);
    expect(playableSteps(pyramid!).filter((step) => step.exerciseId === 'mcgill-curl-up').map((step) => step.reps)).toEqual([6, 4, 2, 6, 4, 2]);
    expect(stepDose({ reps: 8, repsMax: 12, seconds: null, perSide: false })).toBe('8–12');
    expect(spokenCue({ name: 'Bicep curls', reps: 10, repsMax: 12, seconds: null, holdSeconds: null, perSide: false, setIndex: 0, setCount: 2 })).toBe('Bicep curls. Set 1 of 2. 10 to 12 reps.');
    const beginnerSquat = findRoutineSession(ROUTINE_CATALOGUE, 'legs', 'beginner', 1);
    const intermediateSquat = findRoutineSession(ROUTINE_CATALOGUE, 'legs', 'intermediate', 1);
    const advancedSquat = findRoutineSession(ROUTINE_CATALOGUE, 'legs', 'advanced', 1);
    expect(beginnerSquat?.moves[0]?.exerciseId).toBe('squat');
    expect(intermediateSquat?.moves[0]?.exerciseId).toBe('squat');
    expect(advancedSquat?.moves[0]?.exerciseId).toBe('dumbbell-squat');
    expect(advancedSquat?.moves[0]?.name).toBe('Dumbbell squats');
    expect(findRoutineSession(ROUTINE_CATALOGUE, 'home-gym-hiit', 'beginner', 1)?.moves.map((move) => move.exerciseId)).toContain('squat');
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
              schedule: '2–3 days a week.',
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

  it('ships the small clips, one per animation', () => {
    const clips = readdirSync('assets/routines').filter((name) => name.endsWith('.small.mp4'));
    // Every move clip is the rest figure's style, plus the rest loop itself.
    expect(clips).toContain('rest-shake.small.mp4');
    expect(clips).toContain('arm-circle.small.mp4');
    expect(clips).toContain('dumbbell-floor-fly.small.mp4');
    const keys = new Set(ROUTINE_CATALOGUE.exercises.map((exercise) => exercise.animationKey));
    expect([...keys].filter((key) => !clips.includes(`${key}.small.mp4`))).toEqual([]);
    expect(clips.filter((name) => name !== 'rest-shake.small.mp4' && !keys.has(name.replace('.small.mp4', '')))).toEqual([]);
    for (const name of clips) {
      const size = statSync(path.join('assets/routines', name)).size;
      expect(size).toBeGreaterThan(1_000);
      expect(size).toBeLessThan(150_000);
    }
    const loops = readFileSync('src/features/routines/formLoops.ts', 'utf8');
    expect(loops).toContain("require('../../../assets/routines/knee-push-up.small.mp4')");
    expect(loops).toContain("require('../../../assets/routines/arm-circle.small.mp4')");
    expect(loops).not.toContain('DrawnMove');
    expect(readFileSync('src/features/routines/copy.ts', 'utf8')).toContain(ROUTINE_SAFETY);
    expect(readFileSync('src/features/routines/copy.ts', 'utf8')).toContain(ROUTINE_SOURCE.arms);
    expect(readFileSync('src/features/routines/copy.ts', 'utf8')).toContain(MOVE_UP_LINE);
    expect(readFileSync('src/features/routines/RoutineBrowse.tsx', 'utf8')).not.toContain('check with your GP');
  });

  it('stays off unless the TestFlight env var is exactly true', () => {
    expect(guidedRoutinesEnabled({})).toBe(false);
    expect(guidedRoutinesEnabled({ EXPO_PUBLIC_GUIDED_ROUTINES: undefined })).toBe(false);
    expect(guidedRoutinesEnabled({ EXPO_PUBLIC_GUIDED_ROUTINES: 'false' })).toBe(false);
    expect(guidedRoutinesEnabled({ EXPO_PUBLIC_GUIDED_ROUTINES: 'TRUE' })).toBe(false);
    expect(guidedRoutinesEnabled({ EXPO_PUBLIC_GUIDED_ROUTINES: 'true' })).toBe(true);
    const flag = readFileSync('src/domain/guidedRoutinesFlag.ts', 'utf8');
    expect(flag).toContain('EXPO_PUBLIC_GUIDED_ROUTINES');
    expect(flag).not.toContain('GUIDED_ROUTINES_ENABLED = true');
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
    const browse = readFileSync('src/features/routines/RoutineBrowse.tsx', 'utf8');
    expect(browse).toContain('Hint:');
    expect(browse).toContain('label="Start a routine ›"');
    expect(browse).toContain('accessibilityLabel="Start a routine"');
    expect(browse).toContain('tone="success"');
  });

  it('takes strength sets in rounds: one set of each move, then round again until every set is done', () => {
    const arms = findRoutineSession(ROUTINE_CATALOGUE, 'build-arm-muscle', 'advanced', 1)!;
    const steps = playableSteps(arms);
    expect(steps.map((step) => `${step.exerciseId} ${step.setIndex + 1}/${step.setCount}`)).toEqual([
      'bicep-curl 1/4', 'hammer-curl 1/3', 'diamond-push-up 1/3', 'tricep-dip 1/3', 'overhead-triceps-extension 1/4', 'push-up 1/3',
      'bicep-curl 2/4', 'hammer-curl 2/3', 'diamond-push-up 2/3', 'tricep-dip 2/3', 'overhead-triceps-extension 2/4', 'push-up 2/3',
      'bicep-curl 3/4', 'hammer-curl 3/3', 'diamond-push-up 3/3', 'tricep-dip 3/3', 'overhead-triceps-extension 3/4', 'push-up 3/3',
      'bicep-curl 4/4', 'overhead-triceps-extension 4/4',
    ]);
    // Same sets as before, only the order changed.
    expect(steps).toHaveLength(arms.moves.reduce((sum, move) => sum + move.sets, 0));

    // A timed one-set finisher at the end stays last, after every round.
    const finisher = playableSteps(findRoutineSession(ROUTINE_CATALOGUE, 'arms', 'advanced', 1)!);
    expect(finisher.map((step) => step.exerciseId).slice(-3)).toEqual(['skull-crusher', 'tricep-dip', 'plank-shoulder-tap']);
    expect(finisher.slice(0, 6).map((step) => step.exerciseId)).toEqual(['dumbbell-push-up', 'diamond-push-up', 'bicep-curl', 'skull-crusher', 'tricep-dip', 'dumbbell-push-up']);
  });

  it('leaves circuits and HIIT in their own order', () => {
    expect(setRounds([['a1'], ['b1'], ['c1']])).toEqual(['a1', 'b1', 'c1']);
    expect(setRounds([['a1', 'a2'], ['b1'], ['c1', 'c2', 'c3']])).toEqual(['a1', 'b1', 'c1', 'a2', 'c2', 'c3']);
    expect(setRounds([['a1', 'a2'], ['f1']])).toEqual(['a1', 'a2', 'f1']);
    expect(setRounds([])).toEqual([]);
    const core = playableSteps(findRoutineSession(ROUTINE_CATALOGUE, 'core', 'beginner', 1)!);
    expect(core.map((step) => step.exerciseId)).toEqual([
      'mcgill-curl-up', 'bird-dog', 'dead-bug', 'plank', 'glute-bridge', 'mcgill-curl-up', 'bird-dog', 'dead-bug', 'plank', 'glute-bridge',
    ]);
    const pyramid = playableSteps(findRoutineSession(ROUTINE_CATALOGUE, 'core', 'intermediate', 1)!);
    expect(pyramid.slice(0, 4).map((step) => [step.exerciseId, step.reps])).toEqual([['mcgill-curl-up', 6], ['mcgill-curl-up', 4], ['mcgill-curl-up', 2], ['side-plank', null]]);
  });
});
