import { describe, expect, it } from 'vitest';

import {
  DRAW_LARGE_GAP,
  joinDrawnStrokes,
  JOINT_OVERLAP_M,
  routeFromDrawing,
  STROKE_JOIN_M,
} from '@/domain/drawIntent';
import { DRAW_SNAPPED } from '@/domain/routeAdjust';
import { fingerGapMetres } from '@/domain/drawStroke';
import { metresPerPixel } from '@/domain/drawErase';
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

function worstJump(points: readonly OutdoorPoint[]): number {
  let worst = 0;
  for (let index = 1; index < points.length; index += 1) {
    worst = Math.max(worst, metresBetween(points[index - 1]!, points[index]!));
  }
  return worst;
}

function loopCorners(): OutdoorPoint[] {
  return [at(0, 0), at(0, 2400), at(2400, 2400), at(2400, 0), at(0, 0)];
}

function densifyCorners(corners: readonly OutdoorPoint[], stepM: number): OutdoorPoint[] {
  let out: OutdoorPoint[] = [];
  for (let index = 1; index < corners.length; index += 1) {
    const piece = line(corners[index - 1]!, corners[index]!, stepM);
    out = out.length === 0 ? piece : [...out, ...piece.slice(1)];
  }
  return out;
}

function sliceAlong(points: readonly OutdoorPoint[], fromM: number, toM: number): OutdoorPoint[] {
  const out: OutdoorPoint[] = [];
  let walked = 0;
  for (let index = 0; index < points.length; index += 1) {
    if (index > 0) walked += metresBetween(points[index - 1]!, points[index]!);
    if (walked + 1e-6 >= fromM && walked - 1e-6 <= toM) out.push(points[index]!);
  }
  return out;
}

describe('multi-stroke drawing stays one continuous line', () => {
  const loop = densifyCorners(loopCorners(), 20);
  const total = pathMetres(loop);
  const quarter = total / 4;
  const south = sliceAlong(loop, 0, quarter);
  const east = sliceAlong(loop, quarter, quarter * 2);
  const north = sliceAlong(loop, quarter * 2, quarter * 3);
  const west = sliceAlong(loop, quarter * 3, total);

  function expectCleanLoop(strokes: OutdoorPoint[][]) {
    const joined = joinDrawnStrokes(strokes);
    expect(joined.largeGap).toBe(false);
    expect(worstJump(joined.points)).toBeLessThan(40);
    const result = routeFromDrawing({ strokes, closeLoop: true, mode: 'walk', tier: 'max' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.largeGap).toBe(false);
    expect(sketchIsClosed(result.points, 5)).toBe(true);
    expect(result.plan.distanceM).toBeGreaterThan(9_000);
    expect(result.plan.distanceM).toBeLessThan(10_200);
    expect(worstJump(result.points)).toBeLessThan(2_500);
  }

  it('joins strokes drawn out of order around a loop', () => {
    expectCleanLoop([south, north, west, east]);
  });

  it('joins a later stroke that fills a gap, including when that stroke is reversed', () => {
    expectCleanLoop([south, north, east, west]);
    expectCleanLoop([south, north, east, [...west].reverse()]);
  });

  it('treats overlapping halves as one loop, not a doubled retrace', () => {
    expectCleanLoop([
      sliceAlong(loop, 0, total * 0.62),
      sliceAlong(loop, total * 0.38, total),
    ]);
  });

  it('drops a tiny accidental stroke that does not belong to the line', () => {
    const joined = joinDrawnStrokes([loop, [at(800, 800), at(808, 806)]]);
    expect(joined.largeGap).toBe(false);
    expect(pathMetres(joined.points)).toBeLessThan(total + 40);
    expect(joined.points.some((point) => metresBetween(point, at(800, 800)) < 20)).toBe(false);
  });

  it('joins a zoomed-out loop whose finger lifts leave a small on-screen gap', () => {
    const zoom = 11;
    const step = fingerGapMetres(ORIGIN.latitude, zoom);
    const gap = metresPerPixel(ORIGIN.latitude, zoom) * 18;
    const drawn = densifyCorners(loopCorners(), step);
    const drawnM = pathMetres(drawn);
    const q = drawnM / 4;
    const strokes = [
      sliceAlong(drawn, 0, q - gap / 2),
      sliceAlong(drawn, q + gap / 2, q * 2 - gap / 2),
      sliceAlong(drawn, q * 2 + gap / 2, q * 3 - gap / 2),
      sliceAlong(drawn, q * 3 + gap / 2, drawnM),
    ];
    const joined = joinDrawnStrokes(strokes);
    expect(gap).toBeGreaterThan(STROKE_JOIN_M);
    expect(joined.largeGap).toBe(false);
    expect(worstJump(joined.points)).toBeLessThan(gap + 30);
    const result = routeFromDrawing({ strokes, closeLoop: true, mode: 'walk', tier: 'max' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.largeGap).toBe(false);
    expect(result.plan.distanceM).toBeGreaterThan(9_000);
    expect(result.plan.distanceM).toBeLessThan(10_400);
  });

  it('keeps a second lap at twice the distance', () => {
    const joined = joinDrawnStrokes([loop, loop.map((point) => ({ ...point }))]);
    expect(pathMetres(joined.points)).toBeGreaterThan(total * 1.9);
    expect(pathMetres(joined.points)).toBeLessThan(total * 2.1);
  });

  it('joins a Kinder-sized loop when the west side is drawn last to fill the gap', () => {
    const corners: [number, number][] = [
      [0, 0], [-1200, -500], [-3200, -200], [-5600, 300], [-7600, 1200], [-8200, 3200],
      [-7300, 5200], [-5200, 6400], [-3000, 5800], [-1500, 4200], [-700, 2200], [0, 0],
    ];
    const kinder = densifyCorners(corners.map(([east, north]) => at(east, north)), 25);
    const kinderM = pathMetres(kinder);
    const q = kinderM / 4;
    const strokes = [
      sliceAlong(kinder, 0, q),
      sliceAlong(kinder, q * 2, q * 3),
      sliceAlong(kinder, q * 3, kinderM),
      sliceAlong(kinder, q, q * 2),
    ];
    const joined = joinDrawnStrokes(strokes);
    expect(joined.largeGap).toBe(false);
    expect(worstJump(joined.points)).toBeLessThan(40);
    const result = routeFromDrawing({ strokes, closeLoop: true, mode: 'walk', tier: 'max' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.largeGap).toBe(false);
    expect(result.plan.distanceM).toBeGreaterThan(22_000);
    expect(result.plan.distanceM).toBeLessThan(25_000);
  });

  it('joins a long overlapping route quickly', () => {
    const long: OutdoorPoint[] = [];
    for (let index = 0; index <= 8_000; index += 1) long.push(at(index * 8, 0));
    const started = Date.now();
    const joined = joinDrawnStrokes([
      long.slice(0, 3_000),
      long.slice(5_000),
      long.slice(2_900, 5_100),
    ]);
    expect(Date.now() - started).toBeLessThan(1_500);
    expect(joined.largeGap).toBe(false);
    expect(pathMetres(joined.points)).toBeGreaterThan(63_000);
    expect(pathMetres(joined.points)).toBeLessThan(65_000);
  });
});
