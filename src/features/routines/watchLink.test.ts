import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { LINKED_WORKOUT_PENDING, linkedWorkoutLine, recordsWorkouts } from '@/domain/workoutDay';

import { WATCH_START_LINE } from './copy';

describe('routine and watch workout', () => {
  it('shows the watch workout figures it has, and leaves the rest out', () => {
    expect(linkedWorkoutLine({ durationMinutes: 24, averageHeartRate: 121.4, energyKcal: 180.6 })).toBe('Linked workout: 24 min · avg heart rate 121 bpm · 181 kcal');
    expect(linkedWorkoutLine({ durationMinutes: 24, averageHeartRate: null, energyKcal: null })).toBe('Linked workout: 24 min');
    expect(linkedWorkoutLine({ durationMinutes: 24, averageHeartRate: 0, energyKcal: 50 })).toBe('Linked workout: 24 min · 50 kcal');
  });

  it('only mentions a pending watch workout to someone who records workouts', () => {
    const now = new Date('2026-12-05T12:00:00.000Z');
    expect(recordsWorkouts([{ startedAt: '2026-11-20T12:00:00.000Z' }], now)).toBe(true);
    expect(recordsWorkouts([{ startedAt: '2026-10-01T12:00:00.000Z' }], now)).toBe(false);
    expect(recordsWorkouts([], now)).toBe(false);
    expect(LINKED_WORKOUT_PENDING).toBe('No watch workout synced yet. If you recorded one, it links when it arrives.');
  });

  it('wires the line, the Done link and the calendar link', () => {
    expect(WATCH_START_LINE).toBe('Recording on a watch? Start a Strength workout on it now.');
    const browse = readFileSync('src/features/routines/RoutineBrowse.tsx', 'utf8');
    expect(browse.indexOf('{WATCH_START_LINE}')).toBeGreaterThan(-1);
    expect(browse.indexOf('{WATCH_START_LINE}')).toBeLessThan(browse.indexOf('label="Start Warm-up"'));
    const player = readFileSync('src/features/routines/RoutinePlayer.tsx', 'utf8');
    expect(player).toContain('overlappingWorkout(');
    expect(player).toContain('<LinkedWorkout workout={linked} />');
    expect(player).toContain('{LINKED_WORKOUT_PENDING}');
    expect(player).toContain('reloadHealthSources()');
    expect(player).toContain('saveFailed(saveResult)');
    expect(player).not.toContain("includes('did not update')");
    const calendar = readFileSync('src/ui/WorkoutCalendar.tsx', 'utf8');
    expect(calendar).toContain('session.doneAt ? overlappingWorkout(session, workouts) : null');
    expect(calendar).toContain('<LinkedWorkout workout={linked} />');
    const linked = readFileSync('src/ui/LinkedWorkout.tsx', 'utf8');
    expect(linked).toContain('<GarminAttribution model={workout.deviceName} />');
    expect(linked).toContain('WORKOUT_SOURCE_APPLE');
  });

  it('never writes a workout to Apple Health', () => {
    for (const file of ['src/features/routines/RoutinePlayer.tsx', 'src/features/routines/logSession.ts', 'src/ui/LinkedWorkout.tsx']) {
      expect(readFileSync(file, 'utf8')).not.toMatch(/saveWorkout|writeWorkout|HKWorkoutBuilder|requestAuthorization\([^)]*share/i);
    }
  });
});
