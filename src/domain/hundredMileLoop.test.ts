import { describe, expect, it } from 'vitest';

import { applyErase } from '@/domain/drawErase';
import { intentBudget, intentLine, intentPoints, snapDrawnIntent } from '@/domain/drawIntent';
import { orderWipedDrawing, recalculateWiped, wipedParts } from '@/domain/drawJoin';
import { commitDrawStroke, smoothStroke } from '@/domain/drawStroke';
import { routeClientTimeoutMs, type RoutePlan } from '@/domain/findRoute';
import {
  cleanPoints,
  metresBetween,
  pathMetres,
  sketchIsClosed,
  sketchLineCollection,
  type OutdoorPoint,
} from '@/domain/outdoorRoute';
import { routePlanBody } from '@/domain/routeAdjust';
import {
  ORS_SKETCH_POINT_CAP,
  PRO_ROUTE_MAX_M,
  providerChunks,
  routeOverTierLimit,
  stitchRoutedPoints,
} from '@/domain/routeLengthLimit';
import { SAVED_LINE_POINT_CAP, savedLineGeometry } from '@/domain/savedRouteLine';

/**
 * A 100-mile-plus ride or ultra. 165 km is just over 100 miles.
 * Standard still stops at 26 miles and Pro at 200 miles; those plan caps stay.
 * The drawing, snap, rubber, save, and map must still keep the whole line
 * when the plan allows it.
 */
const START: OutdoorPoint = { latitude: 53.3647, longitude: -1.8166 };
const COS = Math.cos((START.latitude * Math.PI) / 180);
const SIDE_M = 41_250;
const LOOP_M = SIDE_M * 4;

function at(eastM: number, northM: number): OutdoorPoint {
  return {
    latitude: START.latitude + northM / 111_320,
    longitude: START.longitude + eastM / (111_320 * COS),
  };
}

function squareLoop(stepM: number): OutdoorPoint[] {
  const corners: [number, number][] = [
    [0, 0],
    [SIDE_M * 0.45, -2_400],
    [SIDE_M, 0],
    [SIDE_M + 1_800, SIDE_M * 0.5],
    [SIDE_M, SIDE_M],
    [SIDE_M * 0.4, SIDE_M + 2_200],
    [0, SIDE_M],
    [-1_600, SIDE_M * 0.45],
    [0, 0],
  ];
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
  out.push(at(0, 0));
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
    mode: 'cycle',
    shape: 'loop',
    profile: 'cycling-regular',
    distanceM: Math.max(1, pathMetres(points)),
    durationMinutes: Math.max(1, Math.round(pathMetres(points) / 250)),
    ascentM: null,
    points,
    snappedStart: null,
    snapDistanceM: null,
  };
}

describe('100-mile-plus loop', () => {
  const drawn = squareLoop(20);
  const dense = squareLoop(8);

  it('is over 100 miles and keeps every coordinate, including the finish', () => {
    expect(LOOP_M).toBeGreaterThan(160_000);
    expect(pathMetres(drawn)).toBeGreaterThan(160_000);
    expect(dense.length).toBeGreaterThan(10_000);
    expect(cleanPoints(dense)).toHaveLength(dense.length);
    expect(sketchIsClosed(dense)).toBe(true);
    const displayed = sketchLineCollection(dense);
    expect(displayed.features[0]?.geometry.coordinates).toHaveLength(dense.length);
    expect(metresBetween(dense[0]!, dense[dense.length - 1]!)).toBeLessThan(1);
  });

  it('smooths and commits the long sketch without dropping the return', () => {
    const finger = squareLoop(12);
    const smooth = smoothStroke(finger);
    expect(smooth.length).toBeGreaterThan(2_000);
    expect(sketchIsClosed(smooth)).toBe(true);
    const committed = commitDrawStroke([], smooth);
    expect(committed[0]).toHaveLength(smooth.length);
    expect(sketchIsClosed(committed[0]!)).toBe(true);
    const closed = intentLine(committed, null, true);
    expect(worstJump(closed)).toBeLessThan(40);
    expect(pathMetres(closed)).toBeGreaterThan(160_000);
  });

  it('turns the long drawing into intent points the server can chunk, without a 100 km leg', () => {
    const line = intentLine([drawn], null, true);
    const budget = intentBudget(pathMetres(line));
    const points = intentPoints(line, budget);
    expect(points.length).toBeGreaterThan(6);
    expect(points.length).toBeLessThanOrEqual(budget);
    expect(points.length).toBeLessThanOrEqual(ORS_SKETCH_POINT_CAP);
    expect(sketchIsClosed(points, 40)).toBe(true);
    expect(points.some((point) => metresBetween(point, at(SIDE_M, SIDE_M)) < 2_000)).toBe(true);
    const chunks = providerChunks(points);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => {
      for (let index = 1; index < chunk.length; index += 1) {
        if (pathMetres([chunk[index - 1]!, chunk[index]!]) > 100_000) return false;
      }
      return true;
    })).toBe(true);
    expect(chunks.every((chunk) => chunk.length <= 50)).toBe(true);
    expect(chunks.every((chunk) => pathMetres(chunk) < 100_000)).toBe(true);
    expect(chunks[0]?.[0]).toEqual(points[0]);
    expect(chunks[chunks.length - 1]?.[chunks[chunks.length - 1]!.length - 1]).toEqual(points[points.length - 1]);
    for (let index = 1; index < chunks.length; index += 1) {
      const previous = chunks[index - 1]!;
      expect(chunks[index]?.[0]).toEqual(previous[previous.length - 1]);
    }
    const body = routePlanBody({
      mode: 'cycle',
      shape: 'loop',
      start: points[0]!,
      end: points[points.length - 1]!,
      sketch: points,
      intent: true,
    });
    expect(body.sketch).toHaveLength(points.length);
    expect(body.sketch[body.sketch.length - 1]).toEqual(points[points.length - 1]);
  });

  it('lets Pro snap a 165 km loop and still refuses it on Standard', () => {
    expect(routeOverTierLimit(165_000, 'standard')).toBe(true);
    expect(routeOverTierLimit(165_000, 'pro')).toBe(false);
    expect(routeOverTierLimit(165_000, 'max')).toBe(false);
    expect(PRO_ROUTE_MAX_M).toBeGreaterThan(165_000);
  });

  it('waits longer than 15 seconds for a 165 km snap, and still stops by two minutes', () => {
    expect(routeClientTimeoutMs(drawn)).toBeGreaterThan(15_000);
    expect(routeClientTimeoutMs(drawn)).toBeLessThanOrEqual(120_000);
    expect(routeClientTimeoutMs(squareLoop(200).slice(0, 20))).toBe(15_000);
  });

  it('snaps a dense 165 km line and keeps more than 10,000 routed points', async () => {
    const result = await snapDrawnIntent({
      strokes: [drawn],
      anchor: null,
      closeLoop: true,
      tier: 'pro',
      send: async () => plan(dense),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.points.length).toBeGreaterThan(10_000);
    expect(sketchIsClosed(result.points, 40)).toBe(true);
    expect(worstJump(result.points)).toBeLessThan(40);
    expect(pathMetres(result.points)).toBeGreaterThan(160_000);
    expect(sketchLineCollection(result.points).features[0]?.geometry.coordinates.length).toBe(result.points.length);
  }, 15_000);

  it('rubber on the long loop keeps the far corner and the finish', () => {
    const wipeAt = at(SIDE_M * 0.45, -2_400);
    const result = applyErase({
      strokes: [drawn],
      snappedLine: dense,
      erasedSnap: null,
      snappedCount: 1,
      path: [wipeAt],
      radiusM: 80,
    });
    expect(result.changed).toBe(true);
    const kept = result.erasedSnap?.flat() ?? [];
    expect(kept.length).toBeGreaterThan(10_000);
    expect(kept.some((point) => metresBetween(point, at(SIDE_M, SIDE_M)) < 40)).toBe(true);
    expect(kept.some((point) => metresBetween(point, at(0, SIDE_M)) < 40)).toBe(true);
  });

  it('Recalculate after a wipe on the long loop does not chord across the square', async () => {
    const wipeAt = at(SIDE_M + 1_800, SIDE_M * 0.5);
    const erased = applyErase({
      strokes: [drawn],
      snappedLine: drawn,
      erasedSnap: null,
      snappedCount: 1,
      path: [wipeAt],
      radiusM: 120,
    });
    const parts = wipedParts(orderWipedDrawing({
      kept: erased.erasedSnap ?? [],
      added: [],
      loop: true,
    }), true);
    const result = await recalculateWiped({
      parts,
      previous: plan(drawn),
      tier: 'pro',
      send: async (waypoints) => {
        const start = waypoints[0]!;
        const end = waypoints[waypoints.length - 1]!;
        return plan([start, end]);
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(sketchIsClosed(result.points, 40)).toBe(true);
    expect(result.points.some((point) => metresBetween(point, START) < 40)).toBe(true);
    expect(pathMetres(result.points)).toBeGreaterThan(150_000);
  });

  it('saves a Douglas-Peucker copy that keeps both ends and the far corner', () => {
    const geometry = savedLineGeometry(dense);
    expect(geometry).not.toBeNull();
    expect(geometry!.length).toBeLessThanOrEqual(SAVED_LINE_POINT_CAP);
    expect(geometry!.length).toBeGreaterThan(4);
    expect(metresBetween(geometry![0]!, dense[0]!)).toBeLessThan(2);
    expect(metresBetween(geometry![geometry!.length - 1]!, dense[dense.length - 1]!)).toBeLessThan(2);
    expect(geometry!.some((point) => metresBetween(point, at(SIDE_M, SIDE_M)) < 50)).toBe(true);
    expect(geometry!.some((point) => metresBetween(point, at(0, SIDE_M)) < 50)).toBe(true);
  });

  it('stitches chunked routed pieces of the long loop on the shared ends', () => {
    const chunks = providerChunks(drawn);
    const joined = stitchRoutedPoints(chunks);
    expect(sketchIsClosed(joined, 40)).toBe(true);
    expect(pathMetres(joined)).toBeGreaterThan(160_000);
    expect(worstJump(joined)).toBeLessThan(40);
  });
});
