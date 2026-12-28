import { describe, expect, it } from 'vitest';

import { intentLine, intentPoints, snapDrawnIntent } from '@/domain/drawIntent';
import { commitDrawStroke, smoothStroke, thinFingerLine } from '@/domain/drawStroke';
import type { RoutePlan } from '@/domain/findRoute';
import {
  metresBetween,
  pathMetres,
  sketchIsClosed,
  sketchLineCollection,
  startCollection,
  type OutdoorPoint,
} from '@/domain/outdoorRoute';
import { DRAW_SNAP_KEPT_LINE, DRAW_SNAP_STRAYED } from '@/domain/routeAdjust';
import { appendUncoveredSketchTail, uncoveredSketchTail } from '@/domain/routeLengthLimit';

/**
 * The 28 Dec 2026 Edale sketch: about 24 km from Edale, north and west round
 * Upper Booth and Kinder, south past Wash and Chapel-en-le-Frith, then back
 * through Bagshaw and Barber Booth. Build 197 sliced a long line at 2,000
 * points and dropped that return. This branch must keep the whole loop, and
 * must put the return back if the snap itself stops halfway.
 */
const EDALE: OutdoorPoint = { latitude: 53.3647, longitude: -1.8166 };
const UPPER_BOOTH: OutdoorPoint = { latitude: 53.3689, longitude: -1.8472 };
const KINDER: OutdoorPoint = { latitude: 53.3845, longitude: -1.8720 };
const WEST: OutdoorPoint = { latitude: 53.3710, longitude: -1.9050 };
const WASH: OutdoorPoint = { latitude: 53.3415, longitude: -1.9085 };
const CHAPEL: OutdoorPoint = { latitude: 53.3248, longitude: -1.9060 };
const BAGSHAW: OutdoorPoint = { latitude: 53.3185, longitude: -1.8720 };
const SPARROWPIT: OutdoorPoint = { latitude: 53.3234, longitude: -1.8580 };
const BARBER_BOOTH: OutdoorPoint = { latitude: 53.3608, longitude: -1.8284 };

const LOOP = [EDALE, UPPER_BOOTH, KINDER, WEST, WASH, CHAPEL, BAGSHAW, SPARROWPIT, BARBER_BOOTH, EDALE];

function densify(corners: readonly OutdoorPoint[], stepM: number): OutdoorPoint[] {
  const out: OutdoorPoint[] = [];
  for (let index = 1; index < corners.length; index += 1) {
    const from = corners[index - 1]!;
    const to = corners[index]!;
    const length = metresBetween(from, to);
    const steps = Math.max(1, Math.round(length / stepM));
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      out.push({
        latitude: from.latitude + (to.latitude - from.latitude) * t,
        longitude: from.longitude + (to.longitude - from.longitude) * t,
      });
    }
  }
  out.push({ ...corners[corners.length - 1]! });
  return out;
}

function nearest(line: readonly OutdoorPoint[], point: OutdoorPoint): number {
  return Math.min(...line.map((item) => metresBetween(item, point)));
}

function plan(points: OutdoorPoint[], ascentM: number | null = 591): RoutePlan {
  return {
    mocked: true,
    mode: 'walk',
    shape: 'loop',
    profile: 'foot-walking',
    distanceM: Math.max(1, pathMetres(points)),
    durationMinutes: Math.max(1, Math.round(pathMetres(points) / 80)),
    ascentM,
    descentM: ascentM == null ? null : 397,
    points,
    snappedStart: null,
    snapDistanceM: null,
  };
}

function drawnLoop(): OutdoorPoint[] {
  return smoothStroke(thinFingerLine(densify(LOOP, 2)));
}

describe('Edale screenshot loop', () => {
  it('keeps the 24 km drawing and the snapped return through Wash, Bagshaw, and Barber Booth', async () => {
    const drawn = drawnLoop();
    expect(pathMetres(drawn)).toBeGreaterThan(20_000);
    expect(pathMetres(drawn)).toBeLessThan(28_000);
    const committed = commitDrawStroke([], drawn);
    expect(committed[0]).toHaveLength(drawn.length);
    expect(sketchIsClosed(committed[0]!)).toBe(true);
    const line = intentLine(committed, null, true);
    const intent = intentPoints(line);
    expect(nearest(intent, CHAPEL)).toBeLessThan(80);
    expect(nearest(intent, BAGSHAW)).toBeLessThan(80);
    expect(nearest(intent, BARBER_BOOTH)).toBeLessThan(80);

    const routed = densify(LOOP, 6);
    expect(routed.length).toBeGreaterThan(2_000);
    const result = await snapDrawnIntent({
      strokes: committed,
      anchor: null,
      closeLoop: true,
      send: async () => plan(routed),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(pathMetres(result.points)).toBeGreaterThan(20_000);
    expect(sketchIsClosed(result.points, 40)).toBe(true);
    expect(nearest(result.points, CHAPEL)).toBeLessThan(40);
    expect(nearest(result.points, BAGSHAW)).toBeLessThan(40);
    expect(nearest(result.points, BARBER_BOOTH)).toBeLessThan(40);
    expect(sketchLineCollection(result.points).features[0]?.geometry.coordinates).toHaveLength(result.points.length);
    expect(startCollection([], result.points, EDALE).features).toHaveLength(1);
    expect(result.keptDrawn).toBe(false);
  }, 20_000);

  it('shows what build 197 dropped: the first 2,000 smoothed points never reach Barber Booth', () => {
    const drawn = drawnLoop();
    expect(drawn.length).toBeGreaterThan(2_000);
    const sliced = drawn.slice(0, 2_000);
    expect(pathMetres(sliced)).toBeLessThan(pathMetres(drawn) - 4_000);
    expect(nearest(sliced, BARBER_BOOTH)).toBeGreaterThan(400);
    expect(sketchIsClosed(sliced)).toBe(false);
  });

  it('puts the southern return back when the snap stops on the western edge', async () => {
    const drawn = drawnLoop();
    const line = intentLine([drawn], null, true);
    const half = densify([EDALE, UPPER_BOOTH, KINDER, WEST], 25);
    expect(uncoveredSketchTail(line, half).length).toBeGreaterThan(2);
    const filled = appendUncoveredSketchTail(half, line);
    expect(filled.keptDrawn).toBe(true);
    expect(nearest(filled.points, CHAPEL)).toBeLessThan(80);
    expect(nearest(filled.points, BAGSHAW)).toBeLessThan(80);
    expect(nearest(filled.points, BARBER_BOOTH)).toBeLessThan(80);

    const result = await snapDrawnIntent({
      strokes: [drawn],
      anchor: null,
      closeLoop: true,
      send: async () => plan(half),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.keptDrawn).toBe(true);
    expect(pathMetres(result.points)).toBeGreaterThan(19_000);
    expect(nearest(result.points, CHAPEL)).toBeLessThan(80);
    expect(nearest(result.points, BAGSHAW)).toBeLessThan(80);
    expect(nearest(result.points, BARBER_BOOTH)).toBeLessThan(80);
    expect(startCollection([], result.points, EDALE).features).toHaveLength(1);
    // The restored part is the drawing, so the note must not say it snapped to paths.
    expect(DRAW_SNAP_KEPT_LINE).toContain('follows your drawing');
    expect(DRAW_SNAP_KEPT_LINE).not.toBe(DRAW_SNAP_STRAYED);
  }, 20_000);

  it('keeps the return when a later routing call fails and the first half still comes back', async () => {
    const drawn = drawnLoop();
    let calls = 0;
    const result = await snapDrawnIntent({
      strokes: [drawn],
      anchor: null,
      closeLoop: true,
      send: async (waypoints) => {
        calls += 1;
        if (calls === 1) return plan(densify([EDALE, UPPER_BOOTH, KINDER, WEST], 25));
        return plan(densify(waypoints.length >= 2 ? [...waypoints] : LOOP, 12));
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(nearest(result.points, CHAPEL)).toBeLessThan(80);
    expect(nearest(result.points, BARBER_BOOTH)).toBeLessThan(80);
    expect(pathMetres(result.points)).toBeGreaterThan(19_000);
  }, 20_000);
});
