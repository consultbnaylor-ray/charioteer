import { describe, expect, it } from 'vitest';

import { applyErase } from '@/domain/drawErase';
import { intentLine, snapDrawnIntent } from '@/domain/drawIntent';
import { orderWipedDrawing, recalculateWiped, wipedParts } from '@/domain/drawJoin';
import type { RoutePlan } from '@/domain/findRoute';
import {
  metresBetween,
  pathMetres,
  removeRouteSpurs,
  sketchIsClosed,
  type OutdoorPoint,
} from '@/domain/outdoorRoute';

/**
 * Edale / Kinder Scout, TestFlight build 199.
 * A closed loop goes up the west rim, out along the northwest spur to the
 * Kinder Downfall tip, and back across the neck. The snapped line kept
 * cutting that neck, and rubbing the cut out then snapping again put it back.
 *
 * The only path to that tip is the same rim both ways, so the routed line
 * retraces itself. Spur removal then treated the drawn peninsula as a stray
 * out-and-back, because progress along the sketch lost the return leg.
 */
const EDALE: OutdoorPoint = { latitude: 53.3647, longitude: -1.8166 };
const WEST_RIM: OutdoorPoint = { latitude: 53.3886, longitude: -1.8805 };
const NECK: OutdoorPoint = { latitude: 53.3973, longitude: -1.8762 };
const TIP: OutdoorPoint = { latitude: 53.4077, longitude: -1.9046 };
const EAST: OutdoorPoint = { latitude: 53.3920, longitude: -1.8677 };
const SOUTH: OutdoorPoint = { latitude: 53.3780, longitude: -1.8380 };

function dense(corners: readonly OutdoorPoint[], stepM = 12): OutdoorPoint[] {
  const out: OutdoorPoint[] = [];
  for (let index = 1; index < corners.length; index += 1) {
    const from = corners[index - 1]!;
    const to = corners[index]!;
    const steps = Math.max(1, Math.round(metresBetween(from, to) / stepM));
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

/** Finger wobble of a few tens of metres, like a zoomed-out sketch. */
function finger(line: readonly OutdoorPoint[], metres = 22): OutdoorPoint[] {
  return line.map((point, index) => ({
    latitude: point.latitude + (Math.sin(index / 6) * metres) / 111_320,
    longitude: point.longitude
      + (Math.cos(index / 5) * metres) / (111_320 * Math.cos((point.latitude * Math.PI) / 180)),
  }));
}

function nearest(line: readonly OutdoorPoint[], point: OutdoorPoint): number {
  return Math.min(...line.map((item) => metresBetween(item, point)));
}

function plan(points: OutdoorPoint[]): RoutePlan {
  return {
    mocked: false,
    mode: 'walk',
    shape: 'loop',
    profile: 'foot-hiking',
    distanceM: Math.max(1, pathMetres(points)),
    durationMinutes: Math.max(1, Math.round(pathMetres(points) / 80)),
    ascentM: null,
    points,
    snappedStart: null,
    snapDistanceM: null,
  };
}

const LOOP = [EDALE, WEST_RIM, NECK, TIP, NECK, EAST, SOUTH, EDALE];

describe('Kinder Downfall peninsula snap', () => {
  it('keeps a drawn out-and-back peninsula that a finger retraced, instead of cutting the neck', () => {
    const routed = dense(LOOP, 10);
    const sketch = finger(dense(LOOP, 8));
    expect(pathMetres(sketch)).toBeGreaterThan(16_000);
    expect(nearest(sketch, TIP)).toBeLessThan(40);
    expect(sketchIsClosed(sketch, 80)).toBe(true);

    const cleaned = removeRouteSpurs(routed, undefined, undefined, sketch);
    expect(nearest(cleaned, TIP)).toBeLessThan(20);
    expect(pathMetres(cleaned)).toBeGreaterThan(pathMetres(routed) - 200);
  });

  it('still drops a stray side spur the finger never reached', () => {
    const origin = EDALE;
    const junction = { latitude: origin.latitude, longitude: origin.longitude - 0.012 };
    const strayTip = { latitude: junction.latitude + 0.0024, longitude: junction.longitude };
    const finish = { latitude: origin.latitude - 0.018, longitude: origin.longitude - 0.012 };
    const routed = dense([origin, junction, strayTip, junction, finish], 10);
    const sketch = dense([origin, junction, finish], 8);
    const cleaned = removeRouteSpurs(routed, undefined, undefined, sketch);
    expect(nearest(cleaned, strayTip)).toBeGreaterThan(150);
  });

  it('snaps the closed Edale loop without dropping the northwest peninsula', async () => {
    const sketch = finger(dense(LOOP, 8));
    const routed = dense(LOOP, 10);
    const result = await snapDrawnIntent({
      strokes: [sketch],
      anchor: null,
      closeLoop: true,
      tier: 'max',
      send: async () => plan(routed),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(nearest(result.points, TIP)).toBeLessThan(30);
    expect(nearest(result.points, NECK)).toBeLessThan(40);
    expect(pathMetres(result.points)).toBeGreaterThan(15_000);
    expect(sketchIsClosed(result.points, 80)).toBe(true);
    // The neck is still on the line, and the tip is still on the line: no cut-across that skips the spur.
    const neckIndex = result.points.findIndex((point) => metresBetween(point, NECK) < 40);
    const tipIndex = result.points.findIndex((point) => metresBetween(point, TIP) < 30);
    expect(neckIndex).toBeGreaterThanOrEqual(0);
    expect(tipIndex).toBeGreaterThan(neckIndex);
  });

  it('does not put the neck cut-across back after Rubber and Recalculate', async () => {
    const sketch = finger(dense(LOOP, 8));
    const routed = dense(LOOP, 10);
    const snapped = await snapDrawnIntent({
      strokes: [sketch],
      anchor: null,
      closeLoop: true,
      tier: 'max',
      send: async () => plan(routed),
    });
    expect(snapped.ok).toBe(true);
    if (!snapped.ok) return;
    expect(nearest(snapped.points, TIP)).toBeLessThan(30);

    // Rub the neck, where a cut-across would sit, then recalculate what is left.
    const erased = applyErase({
      strokes: [sketch],
      snappedLine: snapped.points,
      erasedSnap: null,
      snappedCount: 1,
      path: [NECK],
      radiusM: 50,
    });
    expect(erased.changed).toBe(true);
    const chain = orderWipedDrawing({
      kept: erased.erasedSnap ?? [],
      added: [],
      loop: true,
    });
    const parts = wipedParts(chain, true);
    const again = await recalculateWiped({
      parts,
      previous: snapped.plan,
      tier: 'max',
      send: async (waypoints) => plan(dense([...waypoints], 12)),
    });
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(nearest(again.points, TIP)).toBeLessThan(40);
    expect(pathMetres(again.points)).toBeGreaterThan(14_000);

    // Snapping the same drawing again still keeps the peninsula.
    const resnap = await snapDrawnIntent({
      strokes: [intentLine([sketch], null, true)],
      anchor: null,
      closeLoop: true,
      tier: 'max',
      send: async () => plan(routed),
    });
    expect(resnap.ok).toBe(true);
    if (!resnap.ok) return;
    expect(nearest(resnap.points, TIP)).toBeLessThan(30);
  });
});
