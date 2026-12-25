import { describe, expect, it } from 'vitest';

import { applyErase, rubberRadiusMetres } from '@/domain/drawErase';
import { intentLine, snapDrawnIntent } from '@/domain/drawIntent';
import { orderWipedDrawing, recalculateWiped, wipedParts } from '@/domain/drawJoin';
import { commitDrawStroke, smoothStroke } from '@/domain/drawStroke';
import type { RoutePlan } from '@/domain/findRoute';
import {
  cleanPoints,
  metresBetween,
  pathMetres,
  sketchIsClosed,
  sketchLineCollection,
  simplifyLine,
  type OutdoorPoint,
} from '@/domain/outdoorRoute';

/**
 * Edale / Kinder Scout, 25 Dec 2026. A ~25 km freehand loop from Edale, west past
 * Barber Booth, north round Kinder Reservoir, then back by Upper Booth. Earlier
 * map fixes were written against short Borrowash sketches (about 1–7 km, a few
 * hundred points). A long hill loop crosses 2,000 vertices once the finger line
 * is smoothed, and the old point cap dropped the return.
 */
const EDALE: OutdoorPoint = { latitude: 53.3647, longitude: -1.8166 };
const COS = Math.cos((EDALE.latitude * Math.PI) / 180);

function at(eastM: number, northM: number): OutdoorPoint {
  return {
    latitude: EDALE.latitude + northM / 111_320,
    longitude: EDALE.longitude + eastM / (111_320 * COS),
  };
}

function xy(point: OutdoorPoint): { x: number; y: number } {
  return {
    x: (point.longitude - EDALE.longitude) * 111_320 * COS,
    y: (point.latitude - EDALE.latitude) * 111_320,
  };
}

/** Sketch corners of the Edale–Kinder loop, metres east and north of Edale. */
const LOOP_CORNERS: [number, number][] = [
  [0, 0],
  [-1200, -500],
  [-3200, -200],
  [-5600, 300],
  [-7600, 1200],
  [-8200, 3200],
  [-7300, 5200],
  [-5200, 6400],
  [-3000, 5800],
  [-1500, 4200],
  [-700, 2200],
  [0, 0],
];

function densify(corners: readonly [number, number][], stepM: number): OutdoorPoint[] {
  const out: OutdoorPoint[] = [];
  for (let index = 1; index < corners.length; index += 1) {
    const from = corners[index - 1]!;
    const to = corners[index]!;
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const steps = Math.max(1, Math.round(length / stepM));
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      out.push(at(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t));
    }
  }
  const last = corners[corners.length - 1]!;
  out.push(at(last[0], last[1]));
  return out;
}

function worstJump(points: readonly OutdoorPoint[]): number {
  let worst = 0;
  for (let index = 1; index < points.length; index += 1) {
    worst = Math.max(worst, metresBetween(points[index - 1]!, points[index]!));
  }
  return worst;
}

function plan(points: OutdoorPoint[]): RoutePlan {
  return {
    mocked: true,
    mode: 'walk',
    shape: 'loop',
    profile: 'foot-walking',
    distanceM: Math.max(1, pathMetres(points)),
    durationMinutes: Math.max(1, Math.round(pathMetres(points) / 80)),
    ascentM: null,
    points,
    snappedStart: null,
    snapDistanceM: null,
  };
}

/** Dense finger samples of the 25 km loop, then the same smooth the map applies on lift. */
function drawnLoop(): OutdoorPoint[] {
  const finger = densify(LOOP_CORNERS, 8);
  return smoothStroke(finger);
}

describe('Edale / Kinder Scout long loop', () => {
  it('keeps the closed 25 km sketch after smoothing, instead of dropping the return', () => {
    const finger = densify(LOOP_CORNERS, 8);
    expect(pathMetres(finger)).toBeGreaterThan(23_000);
    expect(finger.length).toBeGreaterThan(1_000);
    const drawn = drawnLoop();
    expect(drawn.length).toBeGreaterThan(2_000);
    expect(sketchIsClosed(drawn)).toBe(true);
    expect(metresBetween(drawn[0]!, drawn[drawn.length - 1]!)).toBeLessThan(8);
    expect(pathMetres(drawn)).toBeGreaterThan(23_000);

    const committed = commitDrawStroke([], drawn);
    expect(committed).toHaveLength(1);
    expect(sketchIsClosed(committed[0]!)).toBe(true);
    expect(cleanPoints(drawn)).toHaveLength(drawn.length);
    const displayed = sketchLineCollection(committed[0]!);
    expect(displayed.features[0]?.geometry.coordinates).toHaveLength(committed[0]!.length);

    const closed = intentLine(committed, null, true);
    expect(sketchIsClosed(closed)).toBe(true);
    expect(worstJump(closed)).toBeLessThan(80);
  });

  it('does not invent a straight chord from the truncated end back to Edale', () => {
    const drawn = drawnLoop();
    const sliced = drawn.slice(0, 2_000);
    // The old cap: a long smoothed loop lost its return, then closeLoop joined the gap.
    if (sliced.length < drawn.length) {
      expect(sketchIsClosed(sliced)).toBe(false);
      expect(metresBetween(sliced[0]!, sliced[sliced.length - 1]!)).toBeGreaterThan(500);
    }
    const kept = intentLine([drawn], null, true);
    expect(worstJump(kept)).toBeLessThan(80);
    expect(pathMetres(kept)).toBeGreaterThan(23_000);
  });

  it('snaps the long loop without a kilometre-scale jump, and keeps a dense routed line whole', async () => {
    const drawn = drawnLoop();
    const routed = densify(LOOP_CORNERS, 8);
    expect(routed.length).toBeGreaterThan(2_000);
    const result = await snapDrawnIntent({
      strokes: [drawn],
      anchor: null,
      closeLoop: true,
      send: async () => plan(routed),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.points.length).toBeGreaterThan(2_000);
    expect(sketchIsClosed(result.points, 40)).toBe(true);
    expect(worstJump(result.points)).toBeLessThan(80);
    expect(pathMetres(result.points)).toBeGreaterThan(23_000);
    const displayed = sketchLineCollection(result.points);
    expect(displayed.features[0]?.geometry.coordinates.length).toBe(result.points.length);
    const far = at(-8200, 3200);
    expect(result.points.some((point) => metresBetween(point, far) < 80)).toBe(true);
  }, 20_000);

  it('rubber on the long snapped loop keeps both the outbound and the return', () => {
    const routed = densify(LOOP_CORNERS, 6);
    expect(routed.length).toBeGreaterThan(2_000);
    const wipeAt = at(-3200, -200);
    const result = applyErase({
      strokes: [drawnLoop()],
      snappedLine: routed,
      erasedSnap: null,
      snappedCount: 1,
      path: [wipeAt],
      radiusM: 40,
    });
    expect(result.changed).toBe(true);
    const kept = result.strokes.flat();
    expect(kept.some((point) => metresBetween(point, at(-8200, 3200)) < 80)).toBe(true);
    expect(kept.some((point) => metresBetween(point, at(-700, 2200)) < 80)).toBe(true);
    expect(result.erasedSnap?.flat().length).toBeGreaterThan(2_000);
  });

  it('Recalculate after a wipe on the long loop does not chord across Kinder', async () => {
    const routed = densify(LOOP_CORNERS, 10);
    const wipeAt = at(-7600, 1200);
    const erased = applyErase({
      strokes: [drawnLoop()],
      snappedLine: routed,
      erasedSnap: null,
      snappedCount: 1,
      path: [wipeAt],
      radiusM: 80,
    });
    expect(erased.erasedSnap?.length).toBeGreaterThan(0);
    const chain = orderWipedDrawing({
      kept: erased.erasedSnap ?? [],
      added: [],
      loop: true,
    });
    const parts = wipedParts(chain, true);
    const result = await recalculateWiped({
      parts,
      previous: plan(routed),
      send: async (waypoints) => {
        const start = waypoints[0]!;
        const end = waypoints[waypoints.length - 1]!;
        const path = densify(
          [
            [xy(start).x, xy(start).y],
            [xy(end).x, xy(end).y],
          ],
          20,
        );
        return plan(path);
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(worstJump(result.points)).toBeLessThan(120);
    expect(sketchIsClosed(result.points, 40)).toBe(true);
    expect(result.points.some((point) => metresBetween(point, EDALE) < 40)).toBe(true);
  });

  it('does not close a routed gap with a straight chord when the snap stops short', async () => {
    const keptA = densify([[0, 0], [-2000, 0], [-2000, 2000]], 20);
    const keptB = densify([[-1800, 2000], [0, 2000], [0, 0]], 20);
    const parts = wipedParts(orderWipedDrawing({ kept: [keptA, keptB], added: [], loop: true }), true);
    const result = await recalculateWiped({
      parts,
      previous: plan([...keptA, ...keptB]),
      send: async (waypoints) => {
        const start = waypoints[0]!;
        // Stop 800 m short of the kept end, as a failed moorland snap can.
        return plan([start, at(xy(start).x + 200, xy(start).y)]);
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(worstJump(result.points)).toBeLessThan(250);
  });

  it('simplify keeps both ends of a line longer than the old 2,000-point cap', () => {
    const routed = densify(LOOP_CORNERS, 6);
    expect(routed.length).toBeGreaterThan(2_000);
    const short = simplifyLine(routed, 500);
    expect(short.length).toBeLessThanOrEqual(500);
    expect(metresBetween(short[0]!, routed[0]!)).toBeLessThan(1);
    expect(metresBetween(short[short.length - 1]!, routed[routed.length - 1]!)).toBeLessThan(1);
  });

  it('the rubber stays a fingertip on a zoomed-out hill map, not a 1.5 km wipe', () => {
    expect(rubberRadiusMetres(EDALE.latitude, 11)).toBeLessThanOrEqual(400);
    expect(rubberRadiusMetres(EDALE.latitude, 12)).toBeLessThan(400);
    expect(rubberRadiusMetres(EDALE.latitude, 12)).toBeGreaterThan(80);
  });
});
