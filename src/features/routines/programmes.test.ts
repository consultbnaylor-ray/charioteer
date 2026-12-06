import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  ROUTINE_CATALOGUE,
  clockText,
  doseText,
  findRoutineSession,
  playableSteps,
  secondsText,
  spokenCue,
  spokenSeconds,
} from './catalogue';
import { DUMBBELL_SQUAT_SAFETY, hiitRestLine, roundsNoRestLine, routineScreenId, routineSessionKey, sessionHeading } from './copy';
import { advance, createPlayer, roundProgress, tickMove, tickRest, type MoveClock, type PlayerState } from './player';
import { effortForLevel, elapsedMinutes } from './logSession';

const LEVELS = ['beginner', 'intermediate', 'advanced'] as const;

function programme(id: string) {
  const found = ROUTINE_CATALOGUE.programmes.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found;
}

function session(programmeId: string, levelId: string, day = 1) {
  const found = findRoutineSession(ROUTINE_CATALOGUE, programmeId, levelId, day);
  if (!found) throw new Error(`${programmeId}/${levelId}/${day}`);
  return found;
}

function totalSets(programmeId: string, levelId: string, day = 1): number {
  return playableSteps(session(programmeId, levelId, day)).length;
}

describe('every programme loads the level and day that was picked', () => {
  it('returns the same programme, level and day for every id in the catalogue', () => {
    for (const prog of ROUTINE_CATALOGUE.programmes) {
      for (const level of prog.levels) {
        for (const day of level.days) {
          const found = session(prog.id, level.id, day.day);
          expect(found.programme.id).toBe(prog.id);
          expect(found.level.id).toBe(level.id);
          expect(found.day.day).toBe(day.day);
          expect(found.level).toBe(level);
        }
      }
    }
  });

  it('never falls back to another level, or another day', () => {
    expect(findRoutineSession(ROUTINE_CATALOGUE, 'core', 'expert', 1)).toBeNull();
    expect(findRoutineSession(ROUTINE_CATALOGUE, 'core', 'advanced', 2)).toBeNull();
    expect(findRoutineSession(ROUTINE_CATALOGUE, 'core', '', 1)).toBeNull();
  });

  it('Core Advanced is not Core Beginner, in the steps or the first move', () => {
    const beginner = playableSteps(session('core', 'beginner'));
    const advanced = playableSteps(session('core', 'advanced'));
    expect(beginner[0]?.name).toBe('McGill curl-up');
    expect(advanced[0]?.name).toBe('Weighted decline sit-ups');
    expect(advanced.map((step) => step.name)).not.toContain('Bird dog');
    expect(advanced.map((step) => step.name)).not.toContain('McGill curl-up');
    expect(advanced.map((step) => step.name)).not.toContain('Dead bug');
  });

  it('keys the player and the routes on programme, level and day, so Core Advanced cannot reuse a Beginner screen', () => {
    const beginner = routineScreenId('routine-play', { programmeId: 'core', levelId: 'beginner', day: '1' });
    const advanced = routineScreenId('routine-play', { programmeId: 'core', levelId: 'advanced', day: '1' });
    expect(beginner).toBe('routine-play/core/beginner/1');
    expect(advanced).toBe('routine-play/core/advanced/1');
    expect(beginner).not.toBe(advanced);
    expect(routineScreenId('routine-play', { programmeId: ['core'], levelId: ['advanced'], day: ['1'] })).toBe(advanced);
    expect(routineScreenId('routine-play', {})).toBeUndefined();
    expect(routineSessionKey('core', 'advanced', '1')).not.toBe(routineSessionKey('core', 'beginner', '1'));

    const layout = readFileSync('src/app/(main)/_layout.tsx', 'utf8');
    for (const name of ['routine-days', 'routine-preview', 'routine-play']) {
      expect(layout).toContain(`'${name}'`);
    }
    expect(layout).toContain('routineScreenId(');
    expect(layout).toContain('dangerouslySingular');

    const screen = readFileSync('src/features/routines/RoutinePlayer.tsx', 'utf8');
    expect(screen).toContain('<RoutineRun key={key}');
    expect(screen).toContain('sessionHeading(session.programme.name, session.level.name, session.day.day, session.option?.name)');
    expect(readFileSync('src/features/routines/RoutineBrowse.tsx', 'utf8')).toContain('sessionHeading(session.programme.name, session.level.name, session.day.day, session.option?.name)');
  });

  it('keys the player and the routes on the option too, so another option starts a clean screen', () => {
    const bike = routineScreenId('routine-play', { programmeId: 'home-gym-hiit', levelId: 'advanced', day: '1', option: 'spin-bike' });
    const rower = routineScreenId('routine-play', { programmeId: 'home-gym-hiit', levelId: 'advanced', day: '1', option: 'rower' });
    expect(bike).toBe('routine-play/home-gym-hiit/advanced/1/spin-bike');
    expect(bike).not.toBe(rower);
    expect(routineSessionKey('home-gym-hiit', 'advanced', '1')).toBe('home-gym-hiit/advanced/1');
    expect(sessionHeading('Home-gym HIIT', 'Advanced', 1, 'Spin bike')).toBe('Home-gym HIIT · Advanced · Day 1 · Spin bike');
  });

  it('shows the level in the header', () => {
    expect(sessionHeading('Core', 'Advanced', 1)).toBe('Core · Advanced · Day 1');
    expect(sessionHeading('Legs', 'Beginner', 3)).toBe('Legs · Beginner · Day 3');
  });
});

describe('levels progress', () => {
  const strength = ROUTINE_CATALOGUE.programmes.filter((item) => item.sessionType === 'strength');

  it('has three distinct levels in every programme, with no duplicate days', () => {
    for (const prog of ROUTINE_CATALOGUE.programmes) {
      expect(prog.levels.map((level) => level.id)).toEqual([...LEVELS]);
      const signatures = new Set<string>();
      for (const level of prog.levels) {
        for (const day of level.days) {
          const signature = JSON.stringify(day.moves);
          expect(signatures.has(signature), `${prog.id} ${level.id} day ${day.day} repeats another day`).toBe(false);
          signatures.add(signature);
        }
      }
    }
  });

  it('adds work from level to level on every strength programme day', () => {
    for (const prog of strength) {
      const days = Math.min(...prog.levels.map((level) => level.days.length));
      for (let day = 1; day <= days; day += 1) {
        const [beginner, intermediate, advanced] = LEVELS.map((level) => totalSets(prog.id, level, day));
        expect(intermediate, `${prog.id} day ${day}`).toBeGreaterThanOrEqual(beginner ?? 0);
        expect(advanced, `${prog.id} day ${day}`).toBeGreaterThanOrEqual(intermediate ?? 0);
      }
      expect(totalSets(prog.id, 'advanced')).toBeGreaterThan(totalSets(prog.id, 'beginner'));
    }
  });

  it('gives Advanced harder moves than Beginner, not just more sets', () => {
    const ids = (programmeId: string, levelId: string) => new Set(programme(programmeId).levels.find((level) => level.id === levelId)?.days.flatMap((day) => day.moves.map((move) => move.exerciseId)));
    for (const [programmeId, expected] of [
      ['legs', ['dumbbell-squat', 'dumbbell-rdl', 'bulgarian-split-squat', 'jump-squat', 'single-leg-calf-raise']],
      ['arms', ['pike-push-up', 'dumbbell-push-up', 'skull-crusher', 'close-grip-dumbbell-press', 'concentration-curl']],
      ['core', ['weighted-sit-up', 'dumbbell-russian-twist', 'hanging-leg-raise', 'side-plank-hip-dip', 'long-lever-plank', 'hollow-rock']],
    ] as const) {
      const advanced = ids(programmeId, 'advanced');
      const beginner = ids(programmeId, 'beginner');
      for (const id of expected) expect(advanced.has(id), `${programmeId} advanced has ${id}`).toBe(true);
      for (const id of expected) expect(beginner.has(id), `${programmeId} beginner has ${id}`).toBe(false);
    }
    const legsMiddle = ids('legs', 'intermediate');
    expect(legsMiddle.has('jump-squat')).toBe(true);
    expect(legsMiddle.has('dumbbell-squat')).toBe(false);
  });

  it('keeps rest to the goal: shorter for bodyweight work, longer for heavy dumbbell work', () => {
    const rest = (programmeId: string) => programme(programmeId).levels.map((level) => level.restSeconds);
    expect(rest('arms')).toEqual([45, 45, 30]);
    expect(rest('legs')).toEqual([60, 45, 90]);
    expect(rest('core')).toEqual([30, 45, 60]);
    expect(rest('build-arm-muscle')).toEqual([60, 90, 120]);
    expect(rest('chest-shoulders')).toEqual([60, 90, 120]);
    expect(rest('home-gym-hiit')).toEqual([40, 20, 0]);
  });

  it('Chest and shoulders Advanced presses and flies on a flat bench; Beginner and Intermediate stay on the floor', () => {
    const ids = (programmeId: string, levelId: string) => new Set(programme(programmeId).levels.find((level) => level.id === levelId)?.days.flatMap((day) => day.moves.map((move) => move.exerciseId)));
    const advanced = ids('chest-shoulders', 'advanced');
    expect(advanced.has('dumbbell-bench-press')).toBe(true);
    expect(advanced.has('dumbbell-bench-fly')).toBe(true);
    expect(advanced.has('dumbbell-floor-press')).toBe(false);
    expect(advanced.has('dumbbell-floor-fly')).toBe(false);
    expect(ids('chest-shoulders', 'intermediate').has('dumbbell-floor-press')).toBe(true);
    expect(ids('chest-shoulders', 'intermediate').has('dumbbell-floor-fly')).toBe(true);
    expect(ids('chest-shoulders', 'beginner').has('dumbbell-floor-press')).toBe(true);
    const press = session('chest-shoulders', 'advanced').moves.find((move) => move.exerciseId === 'dumbbell-bench-press');
    expect(press?.name).toBe('Dumbbell bench press');
    expect(press?.animationKey).toBe('dumbbell-bench-press');
  });

  it('states the equipment', () => {
    expect(programme('arms').blurb).toContain('chair');
    expect(programme('legs').levels[2]?.note).toBe('Needs dumbbells and a bench.');
    expect(programme('build-arm-muscle').blurb).toContain('dumbbells');
    expect(programme('chest-shoulders').blurb).toContain('dumbbells');
    expect(programme('chest-shoulders').levels[2]?.note).toBe('Needs dumbbells and a flat bench.');
    expect(programme('core').levels[2]?.note).toBe('Needs a dumbbell. Decline bench best; no bench, use the floor.');
  });
});

describe('Core Advanced is gym strength with weights', () => {
  const advanced = session('core', 'advanced');
  const steps = playableSteps(advanced);

  it('is straight sets of weighted work, 3 to 4 sets of 8 to 12 on the weighted moves', () => {
    expect(advanced.level.rounds).toBe(1);
    for (const move of advanced.moves) {
      if (!['weighted-sit-up', 'dumbbell-russian-twist', 'hanging-leg-raise', 'side-plank-hip-dip'].includes(move.exerciseId)) continue;
      expect(move.sets).toBeGreaterThanOrEqual(3);
      expect(move.sets).toBeLessThanOrEqual(4);
      expect(move.reps).toBe(8);
      expect(move.repsMax).toBe(12);
    }
    expect(steps.length).toBeGreaterThanOrEqual(19);
    expect(advanced.moves.map((move) => move.name)).toEqual([
      'Weighted decline sit-ups', 'Dumbbell Russian twists', 'Hanging leg raises', 'Side plank hip dips', 'Long-lever plank', 'Hollow rocks',
    ]);
  });

  it('keeps the approved safety line on every weighted move, and a floor option on the sit-up', () => {
    for (const id of ['weighted-sit-up', 'dumbbell-russian-twist', 'dumbbell-rdl', 'bulgarian-split-squat', 'dumbbell-squat']) {
      const exercise = ROUTINE_CATALOGUE.exercises.find((item) => item.id === id);
      expect(exercise?.cues, id).toContain(DUMBBELL_SQUAT_SAFETY);
    }
    const situp = ROUTINE_CATALOGUE.exercises.find((item) => item.id === 'weighted-sit-up');
    expect(situp?.cues).toContain('No bench? Do it on the floor.');
  });

  it('sits Intermediate between Beginner and Advanced', () => {
    const beginner = session('core', 'beginner');
    const middle = session('core', 'intermediate');
    expect(middle.level.rounds).toBe(2);
    expect(middle.moves.length).toBeGreaterThan(beginner.moves.length);
    expect(middle.moves.map((move) => move.exerciseId)).not.toContain('weighted-sit-up');
    expect(playableSteps(middle).length).toBeGreaterThan(playableSteps(beginner).length);
  });
});

describe('HIIT in three levels', () => {
  it('Beginner is 8 rounds of 20 s on, 40 s rest', () => {
    const run = session('home-gym-hiit', 'beginner');
    const steps = playableSteps(run);
    expect(steps).toHaveLength(8);
    expect(steps.every((step) => step.seconds === 20)).toBe(true);
    expect(run.level.restSeconds).toBe(40);
    expect(steps.map((step) => [step.roundIndex, step.roundCount])).toEqual(Array.from({ length: 8 }, (_, i) => [i, 8]));
  });

  it('Intermediate is 12 rounds of 40 s on, 20 s rest, six hard moves twice through', () => {
    const run = session('home-gym-hiit', 'intermediate');
    const steps = playableSteps(run);
    expect(steps).toHaveLength(12);
    expect(steps.every((step) => step.seconds === 40)).toBe(true);
    expect(run.level.restSeconds).toBe(20);
    expect(run.level.schedule).toBe('12 rounds of 40 s on, 20 s rest. About 12 min.');
    const six = ['Burpees', 'Jump squats', 'Mountain climbers', 'Skater jumps', 'High knees', 'Jumping lunges'];
    expect(steps.map((step) => step.name)).toEqual([...six, ...six]);
    expect(steps.map((step) => [step.roundIndex + 1, step.roundCount])).toEqual(Array.from({ length: 12 }, (_, i) => [i + 1, 12]));
    expect(steps.map((step) => step.animationKey)).toEqual(
      ['burpee', 'jump-squat', 'mountain-climber', 'skater-jump', 'high-knees', 'jumping-lunge', 'burpee', 'jump-squat', 'mountain-climber', 'skater-jump', 'high-knees', 'jumping-lunge'],
    );
  });

  it('Advanced is the Norwegian 4×4: 4 minutes hard, 3 minutes easy, four times, no rest stops, on a spin bike by default', () => {
    const run = session('home-gym-hiit', 'advanced');
    const steps = playableSteps(run);
    expect(run.level.restSeconds).toBe(0);
    expect(run.option?.id).toBe('spin-bike');
    expect(steps.map((step) => [step.name, step.seconds, step.roundIndex + 1])).toEqual([
      ['Hard spin', 240, 1], ['Easy spin', 180, 1],
      ['Hard spin', 240, 2], ['Easy spin', 180, 2],
      ['Hard spin', 240, 3], ['Easy spin', 180, 3],
      ['Hard spin', 240, 4], ['Easy spin', 180, 4],
    ]);
    expect(steps.map((step) => step.animationKey)).toEqual(Array.from({ length: 4 }, () => ['spin-bike', 'spin-bike-easy']).flat());
    expect(run.level.note).toBe('Hard is 85–95% of max heart rate, not all-out.');
    expect(run.level.schedule).toBe('4 × (4 min hard, 3 min easy).');
  });

  it('Advanced has three options: spin bike, rower, and no kit, each a 4×4', () => {
    const day = ROUTINE_CATALOGUE.programmes.find((item) => item.id === 'home-gym-hiit')?.levels.find((item) => item.id === 'advanced')?.days[0];
    expect(day?.options?.map((option) => [option.id, option.name])).toEqual([['spin-bike', 'Spin bike'], ['rower', 'Rower'], ['no-kit', 'No kit']]);
    const clip = (optionId: string) => {
      const run = findRoutineSession(ROUTINE_CATALOGUE, 'home-gym-hiit', 'advanced', 1, optionId)!;
      return { run, steps: playableSteps(run) };
    };
    const rower = clip('rower');
    expect(rower.run.option?.id).toBe('rower');
    expect(rower.steps.map((step) => [step.name, step.seconds, step.animationKey])).toEqual(
      Array.from({ length: 4 }, () => [['Hard row', 240, 'rower'], ['Easy row', 180, 'rower-easy']]).flat(),
    );
    const none = clip('no-kit');
    // Each hard 4 minutes is eight 30 s blocks, burpees then jump squats, then 3 minutes marching.
    const round = (n: number) => none.steps.filter((step) => step.roundIndex === n).map((step) => [step.name, step.seconds]);
    const block: [string, number][] = Array.from({ length: 4 }, () => [['Hard burpees', 30], ['Hard jump squats', 30]] as [string, number][]).flat();
    for (let n = 0; n < 4; n += 1) expect(round(n)).toEqual([...block, ['Easy march', 180]]);
    expect(none.steps.filter((step) => step.roundIndex === 0).slice(0, 8).reduce((sum, step) => sum + (step.seconds ?? 0), 0)).toBe(240);
    expect(none.steps.map((step) => step.animationKey).slice(0, 3)).toEqual(['burpee', 'jump-squat', 'burpee']);
    expect(none.steps[0]?.roundCount).toBe(4);
    // Unknown or missing option: the first one.
    expect(findRoutineSession(ROUTINE_CATALOGUE, 'home-gym-hiit', 'advanced', 1, 'nope')?.option?.id).toBe('spin-bike');
    expect(findRoutineSession(ROUTINE_CATALOGUE, 'home-gym-hiit', 'advanced', 1)?.option?.id).toBe('spin-bike');
    // Levels with one way to do them have no option.
    expect(findRoutineSession(ROUTINE_CATALOGUE, 'home-gym-hiit', 'beginner', 1, 'rower')?.option).toBeNull();
  });

  it('every option plays a whole 4×4 in 28 minutes', () => {
    for (const optionId of ['spin-bike', 'rower', 'no-kit']) {
      const run = findRoutineSession(ROUTINE_CATALOGUE, 'home-gym-hiit', 'advanced', 1, optionId)!;
      const steps = playableSteps(run);
      expect(steps.reduce((sum, step) => sum + (step.seconds ?? 0), 0), optionId).toBe(4 * (240 + 180));
    }
  });

  it('says hard but steady on the hard intervals, on screen and aloud, and never "all-out" or a sprint', () => {
    for (const optionId of ['spin-bike', 'rower', 'no-kit']) {
      const run = findRoutineSession(ROUTINE_CATALOGUE, 'home-gym-hiit', 'advanced', 1, optionId)!;
      const hard = playableSteps(run).filter((step) => step.name.startsWith('Hard'));
      expect(hard.length, optionId).toBeGreaterThan(0);
      for (const step of hard) {
        expect(step.hint, step.name).toBeTruthy();
        expect(step.say, step.name).toBeTruthy();
        expect(spokenCue(step).toLowerCase(), step.name).not.toContain('all-out');
      }
    }
    const bike = playableSteps(session('home-gym-hiit', 'advanced'))[0]!;
    expect(bike.hint).toBe("Hard but steady, 8 out of 10. Don't sprint the first minute.");
    expect(spokenCue(bike)).toBe('Hard spin. 4 minutes. Hard, not a sprint. Pace yourself.');
  });

  it('plays a whole 4×4 in 28 minutes, and Beginner in 7 min 20 s, from the timer alone', () => {
    const play = (levelId: string) => {
      const run = session('home-gym-hiit', levelId);
      const steps = playableSteps(run);
      const clocks: MoveClock[] = steps.map((step) => ({ seconds: step.seconds }));
      let state: PlayerState = createPlayer(clocks, run.level.restSeconds);
      let seconds = 0;
      while (state.phase !== 'done') {
        const step = state.phase === 'rest' ? tickRest(state, clocks) : tickMove(state, clocks);
        state = step.state;
        seconds += 1;
        if (seconds > 10_000) throw new Error('never finishes');
      }
      return { seconds, done: state.done.filter(Boolean).length, total: steps.length };
    };
    expect(play('advanced')).toEqual({ seconds: 4 * (240 + 180), done: 8, total: 8 });
    expect(play('beginner')).toEqual({ seconds: 8 * 20 + 7 * 40, done: 8, total: 8 });
    expect(play('intermediate')).toEqual({ seconds: 12 * 40 + 11 * 20, done: 12, total: 12 });
  });

  it('saves the time that actually passed', () => {
    expect(elapsedMinutes('2026-12-05T07:00:00.000Z', '2026-12-05T07:28:00.000Z')).toBe(28);
    expect(elapsedMinutes('2026-12-05T07:00:00.000Z', '2026-12-05T07:09:10.000Z')).toBe(9);
    expect(effortForLevel('advanced')).toBe('hard');
    const screen = readFileSync('src/features/routines/RoutinePlayer.tsx', 'utf8');
    expect(screen).toContain('seconds: elapsedSeconds(startedAt.current, endedAt) ?? 0');
    expect(screen).toContain('endedAt,');
    expect(screen).not.toMatch(/durationMinutes:\s*\d/);
  });

  it('shows rounds in the progress row, and the next round while resting', () => {
    const run = session('home-gym-hiit', 'beginner');
    const steps = playableSteps(run);
    const clocks: MoveClock[] = steps.map((step) => ({ seconds: step.seconds }));
    const rounds = steps.map((step) => step.roundIndex);
    let state = createPlayer(clocks, run.level.restSeconds);
    let progress = roundProgress(state, rounds);
    expect(progress.label).toBe('Round 1 of 8');
    expect(progress.segments).toHaveLength(8);
    expect(progress.segments[0]).toBe('now');
    state = advance(state, clocks).state;
    expect(state.phase).toBe('rest');
    progress = roundProgress(state, rounds);
    expect(progress.label).toBe('Next: round 2 of 8');
    expect(progress.segments[0]).toBe('done');
    while (state.phase !== 'done') state = (state.phase === 'rest' ? tickRest(state, clocks) : tickMove(state, clocks)).state;
    expect(roundProgress(state, rounds).label).toBe('8 of 8 rounds done');
  });

  it('formats long times, and says them aloud', () => {
    expect(secondsText(20)).toBe('20 s');
    expect(secondsText(240)).toBe('4 min');
    expect(secondsText(90)).toBe('1 min 30 s');
    expect(clockText(45)).toBe('45 s');
    expect(clockText(240)).toBe('4:00');
    expect(clockText(179)).toBe('2:59');
    expect(spokenSeconds(20)).toBe('20 seconds');
    expect(spokenSeconds(60)).toBe('1 minute');
    expect(spokenSeconds(180)).toBe('3 minutes');
    expect(spokenSeconds(90)).toBe('90 seconds');
    const hard = playableSteps(session('home-gym-hiit', 'advanced'))[0]!;
    expect(spokenCue(hard)).toBe('Hard spin. 4 minutes. Hard, not a sprint. Pace yourself.');
    expect(doseText({ sets: 3, reps: null, repsMax: null, repsEach: null, seconds: 30, holdSeconds: null, perSide: false })).toBe('3 × 30 s');
    expect(hiitRestLine(40)).toBe('Rest for 40 s');
    expect(roundsNoRestLine(4)).toBe('4 rounds, no rest stops.');
  });

  it('keeps the existing safety notice', () => {
    const copy = readFileSync('src/features/routines/copy.ts', 'utf8');
    expect(copy).toContain("Warm up first. Stop if you feel pain. If you have a health condition, or haven't exercised for a while, check with your GP before you start.");
  });
});

describe('Zagan cues', () => {
  it('has recorded clips for every spoken line in every programme', () => {
    const manifest = JSON.parse(readFileSync('src/features/routines/zaganCueManifest.json', 'utf8')) as { lines: Record<string, string[]>; clips: Record<string, unknown> };
    const sources = readFileSync('src/features/routines/zaganCueSources.ts', 'utf8');
    for (const prog of ROUTINE_CATALOGUE.programmes) {
      for (const level of prog.levels) {
        for (const day of level.days) {
          for (const option of day.options ?? [null]) {
            const run = findRoutineSession(ROUTINE_CATALOGUE, prog.id, level.id, day.day, option?.id)!;
            for (const step of playableSteps(run)) {
              const keys = manifest.lines[spokenCue(step)];
              expect(keys, spokenCue(step)).toBeDefined();
              for (const key of keys ?? []) {
                expect(manifest.clips[key], key).toBeDefined();
                expect(sources, key).toContain(`'${key}': require(`);
              }
            }
          }
        }
      }
    }
  });
});

describe('bundled routine assets', () => {
  it('every require() in the routines code points at a file that exists, with the exact case', () => {
    const dir = 'src/features/routines';
    const files = readdirSync(dir).filter((name) => /\.(ts|tsx)$/.test(name) && !name.endsWith('.test.ts'));
    let count = 0;
    for (const file of files) {
      const source = readFileSync(path.join(dir, file), 'utf8');
      for (const match of source.matchAll(/require\('(\.[^']+)'\)/g)) {
        const target = path.resolve(dir, match[1]!);
        const listing = readdirSync(path.dirname(target));
        expect(listing, `${file}: ${match[1]}`).toContain(path.basename(target));
        count += 1;
      }
    }
    expect(count).toBeGreaterThan(100);
  });
});

describe('figures', () => {
  it('has a clip for every exercise and none of the old drawn figures', () => {
    const loops = readFileSync('src/features/routines/formLoops.ts', 'utf8');
    const clips = new Set([...loops.matchAll(/'([a-z0-9-]+)': require/g)].map((match) => match[1]));
    for (const exercise of ROUTINE_CATALOGUE.exercises) expect(clips.has(exercise.animationKey), exercise.id).toBe(true);
    for (const id of ['squat', 'dumbbell-squat', 'reverse-lunge', 'calf-raise', 'wall-sit', 'high-knees', 'arm-circle', 'dumbbell-floor-fly', 'march', 'jump-squat', 'jumping-jack', 'hanging-leg-raise']) {
      expect(clips.has(id), id).toBe(true);
    }
    const player = readFileSync('src/features/routines/RoutinePlayer.tsx', 'utf8');
    expect(player).not.toContain('isDrawnMove');
    expect(player).not.toContain('<DrawnMove');
  });

  it('Arms uses dumbbells at every level, with the flat-bench moves and dumbbell push-ups only in Advanced', () => {
    const arms = programme('arms');
    const ids = (levelId: string) => new Set(arms.levels.find((level) => level.id === levelId)?.days.flatMap((day) => day.moves.map((move) => move.exerciseId)));
    for (const levelId of ['beginner', 'intermediate', 'advanced']) {
      const level = ids(levelId);
      expect(['bicep-curl', 'hammer-curl', 'overhead-triceps-extension'].some((id) => level.has(id)), `${levelId} has a dumbbell move`).toBe(true);
    }
    for (const id of ['dumbbell-push-up', 'skull-crusher', 'close-grip-dumbbell-press', 'concentration-curl']) {
      expect(ids('advanced').has(id)).toBe(true);
      expect(ids('intermediate').has(id)).toBe(false);
      expect(ids('beginner').has(id)).toBe(false);
    }
    // Advanced push-ups are the dumbbell version; Beginner and Intermediate keep their floor push-ups.
    expect(ids('advanced').has('push-up')).toBe(false);
    expect(ids('intermediate').has('push-up')).toBe(true);
    expect(ids('beginner').has('knee-push-up')).toBe(true);
    expect(arms.levels.find((level) => level.id === 'advanced')?.note).toBe('Needs dumbbells and a flat bench.');
  });
});
