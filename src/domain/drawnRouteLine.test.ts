import { describe, expect, it } from 'vitest';

import {
  DRAW_LARGE_GAP,
  joinDrawnStrokes,
  JOINT_OVERLAP_M,
  routeFromDrawing,
  STROKE_JOIN_M,
} from '@/domain/drawIntent';
import { DRAW_SNAPPED } from '@/domain/routeAdjust';
import { metresBetween, pathMetres, sketchIsClosed, type OutdoorPoint } from '@/domain/outdoorRoute';
import { NO_CLIMB_LINE, routeSnapLines } from '@/domain/findRoute';

const ORIGIN: OutdoorPoint = { latitude: 53.3647, longitude: -1.8166 };

function at(eastM: number, northM: number): OutdoorPoint {
  const cos = Math.cos((ORIGIN.latitude * Math.PI) / 180);
  return {
    latitude: ORIGIN.latitude + northM / 111_320,
    longitude: ORIGIN.longitude + eastM / (111_320 * cos),
  };
}

function line(from: OutdoorPoint, to: OutdoorPoint, stepM = 20): OutdoorPoint[] {
  const length = metresBetween(from, to);
  const steps = Math.max(1, Math.round(length / stepM));
  const out: OutdoorPoint[] = [];
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    out.push({
      latitude: from.latitude + (to.latitude - from.latitude) * t,
      longitude: from.longitude + (to.longitude - from.longitude) * t,
    });
  }
  return out;
}

describe('a drawn route is the joined drawing', () => {
  it('bridges a small gap between strokes and counts the join once', () => {
    expect(STROKE_JOIN_M).toBe(250);
    const first = line(at(0, 0), at(400, 0));
    const second = line(at(520, 0), at(900, 0));
    expect(metresBetween(first[first.length - 1]!, second[0]!)).toBeGreaterThan(100);
    expect(metresBetween(first[first.length - 1]!, second[0]!)).toBeLessThan(STROKE_JOIN_M);
    const joined = joinDrawnStrokes([first, second]);
    expect(joined.largeGap).toBe(false);
    const result = routeFromDrawing({ strokes: [first, second], mode: 'walk', tier: 'max' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.points).toEqual(result.points);
    expect(result.plan.distanceM).toBe(Math.max(1, pathMetres(result.points)));
    expect(result.routeM).toBe(result.drawnM);
    expect(result.plan.distanceM).toBeGreaterThan(850);
    expect(result.plan.distanceM).toBeLessThan(950);
    expect(result.plan.ascentM).toBeNull();
    expect(routeSnapLines(result.plan)).toContain(NO_CLIMB_LINE);
    expect(DRAW_SNAPPED).toBe('Route follows your drawing. Trace the dashed paths for the best line.');
  });

  it('trims an overlap at a joint so the distance is not counted twice', () => {
    const first = line(at(0, 0), at(500, 0));
    // Starts 80 m back over the first stroke, then carries on.
    const second = line(at(420, 0), at(800, 0));
    const joined = joinDrawnStrokes([first, second]);
    const once = pathMetres(line(at(0, 0), at(800, 0)));
    expect(pathMetres(joined.points)).toBeLessThan(once + 30);
    expect(pathMetres(joined.points)).toBeGreaterThan(once - 30);
    const result = routeFromDrawing({ strokes: [first, second], mode: 'walk', tier: 'max' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.distanceM).toBe(Math.max(1, pathMetres(result.points)));
    // The overlapped 80 m is not added again.
    expect(result.plan.distanceM).toBeLessThan(once + 40);
  });

  it('reverses a stroke that starts nearer the far end of the line', () => {
    const first = line(at(0, 0), at(400, 0));
    const backwards = line(at(800, 0), at(420, 0));
    const joined = joinDrawnStrokes([first, backwards]);
    expect(metresBetween(joined.points[0]!, at(0, 0))).toBeLessThan(5);
    expect(metresBetween(joined.points[joined.points.length - 1]!, at(800, 0))).toBeLessThan(5);
    const result = routeFromDrawing({ strokes: [first, backwards], mode: 'walk', tier: 'max' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.distanceM).toBe(Math.max(1, pathMetres(result.points)));
    expect(result.plan.distanceM).toBeLessThan(860);
  });

  it('closes a loop drawn in several strokes and saves that line\'s length', () => {
    const north = line(at(0, 0), at(0, 600));
    const east = line(at(40, 640), at(600, 640));
    const south = line(at(640, 600), at(640, 40));
    const west = line(at(600, 0), at(30, 0));
    const result = routeFromDrawing({
      strokes: [north, east, south, west],
      closeLoop: true,
      mode: 'walk',
      tier: 'max',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(sketchIsClosed(result.points, 5)).toBe(true);
    expect(result.plan.points).toEqual(result.points);
    expect(result.plan.distanceM).toBe(Math.max(1, pathMetres(result.points)));
    expect(result.plan.shape).toBe('loop');
    // About 2.4 km round the square, not a doubled lap.
    expect(result.plan.distanceM).toBeGreaterThan(2_200);
    expect(result.plan.distanceM).toBeLessThan(2_700);
  });

  it('still joins a wide gap, says so, and does not block the route', () => {
    const first = line(at(0, 0), at(300, 0));
    const second = line(at(900, 0), at(1_200, 0));
    const joined = joinDrawnStrokes([first, second]);
    expect(joined.largeGap).toBe(true);
    const result = routeFromDrawing({ strokes: [first, second], mode: 'walk', tier: 'max' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.largeGap).toBe(true);
    expect(DRAW_LARGE_GAP).toContain('straight line');
    expect(result.plan.distanceM).toBe(Math.max(1, pathMetres(result.points)));
  });

  it('keeps an out-and-back to a summit at its full doubled distance', () => {
    const up = line(at(0, 0), at(0, 800));
    const down = line(at(0, 800), at(0, 0));
    const result = routeFromDrawing({ strokes: [up, down], mode: 'walk', tier: 'max' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.distanceM).toBe(Math.max(1, pathMetres(result.points)));
    expect(result.plan.distanceM).toBeGreaterThan(1_500);
    expect(result.plan.distanceM).toBeLessThan(1_700);
  });

  it('keeps a figure-of-eight crossing', () => {
    const left = [
      ...line(at(0, 0), at(-300, 200)),
      ...line(at(-300, 200), at(0, 400)).slice(1),
      ...line(at(0, 400), at(0, 0)).slice(1),
    ];
    const right = [
      ...line(at(0, 0), at(300, 200)),
      ...line(at(300, 200), at(0, 400)).slice(1),
      ...line(at(0, 400), at(0, 0)).slice(1),
    ];
    const result = routeFromDrawing({ strokes: [left, right], mode: 'walk', tier: 'max' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.points.some((point) => metresBetween(point, at(-300, 200)) < 40)).toBe(true);
    expect(result.points.some((point) => metresBetween(point, at(300, 200)) < 40)).toBe(true);
    expect(result.plan.distanceM).toBe(Math.max(1, pathMetres(result.points)));
    expect(result.plan.distanceM).toBeGreaterThan(1_800);
  });

  it('keeps both stem legs of a lollipop', () => {
    const stemOut = line(at(0, 0), at(0, 400));
    const loop = [
      ...line(at(0, 400), at(200, 550)),
      ...line(at(200, 550), at(0, 700)).slice(1),
      ...line(at(0, 700), at(-200, 550)).slice(1),
      ...line(at(-200, 550), at(0, 400)).slice(1),
    ];
    const stemBack = line(at(0, 400), at(0, 0));
    const result = routeFromDrawing({ strokes: [stemOut, loop, stemBack], mode: 'walk', tier: 'max' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.distanceM).toBe(Math.max(1, pathMetres(result.points)));
    // Stem twice (800 m) plus the loop. Dropping the return stem would fall near 1.2 km.
    expect(result.plan.distanceM).toBeGreaterThan(1_700);
  });

  it('drops a stroke that overshoots the T where the next stroke starts', () => {
    // North edge runs 300 m past the junction. The next stroke starts at the T and heads south.
    const north = line(at(0, 2000), at(1800, 2000));
    const south = line(at(1500, 2000), at(1500, 1400));
    const joined = joinDrawnStrokes([north, south]);
    expect(joined.points.some((point) => metresBetween(point, at(1800, 2000)) < 15)).toBe(false);
    expect(joined.points.some((point) => metresBetween(point, at(1500, 2000)) < 15)).toBe(true);
    const once = 1500 + 600;
    expect(pathMetres(joined.points)).toBeLessThan(once + 40);
    const result = routeFromDrawing({ strokes: [north, south], mode: 'walk', tier: 'max' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.points.some((point) => metresBetween(point, at(1800, 2000)) < 15)).toBe(false);
    expect(result.plan.distanceM).toBe(Math.max(1, pathMetres(result.points)));
    expect(result.plan.distanceM).toBeLessThan(once + 40);
  });

  it('drops the previous end when the next stroke starts back along it', () => {
    const first = line(at(0, 0), at(800, 0));
    // Starts 200 m before the previous end, then leaves the line.
    const second = line(at(600, 0), at(600, -500));
    const joined = joinDrawnStrokes([first, second]);
    expect(joined.points.some((point) => metresBetween(point, at(800, 0)) < 15)).toBe(false);
    expect(joined.points.some((point) => metresBetween(point, at(600, 0)) < 15)).toBe(true);
    const once = 600 + 500;
    expect(pathMetres(joined.points)).toBeLessThan(once + 40);
    const result = routeFromDrawing({ strokes: [first, second], mode: 'walk', tier: 'max' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.points.some((point) => metresBetween(point, at(800, 0)) < 15)).toBe(false);
    expect(result.plan.distanceM).toBeLessThan(once + 40);
  });

  it('keeps a long overshoot past the joint window', () => {
    const north = line(at(0, 2000), at(2200, 2000));
    const south = line(at(1500, 2000), at(1500, 1400));
    const joined = joinDrawnStrokes([north, south]);
    // 700 m past the T is longer than the 400 m joint window, so the overshoot stays.
    expect(joined.points.some((point) => metresBetween(point, at(2200, 2000)) < 20)).toBe(true);
  });

  it('still trims a short finger restart at the joint', () => {
    expect(JOINT_OVERLAP_M).toBe(80);
    const first = line(at(0, 0), at(500, 0));
    const second = line(at(440, 0), at(800, 0));
    const joined = joinDrawnStrokes([first, second]);
    const once = pathMetres(line(at(0, 0), at(800, 0)));
    expect(pathMetres(joined.points)).toBeLessThan(once + 30);
    const result = routeFromDrawing({ strokes: [first, second], mode: 'walk', tier: 'max' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.distanceM).toBeLessThan(once + 40);
  });
});
