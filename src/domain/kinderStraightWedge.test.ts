import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  DRAWN_SECTION_MAX_M,
  drawnSectionAllowed,
  keepShortSketchTail,
  pathLengthM,
  stitchPlanWithSketchTail,
} from '@/domain/routeLengthLimit';
import { metresBetween, type OutdoorPoint } from '@/domain/outdoorRoute';

/**
 * Edale / Kinder Scout, 29 Dec 2026. The neck cut-across stayed gone, but the
 * snapped line near Kinder Downfall drew two long straight legs south-east
 * across open moor and back, a narrow wedge the sketch had not drawn as
 * straight lines. The banner said part of the line had no path under it.
 *
 * The route had stayed on the rim. One sketch corner sat inland. The missed
 * tail was put back as the sparse sketch corners, which draws crow-flies
 * legs out and back across the moor.
 */
const RIM_SOUTH: OutdoorPoint = { latitude: 53.3934, longitude: -1.8785 };
const RIM_MID: OutdoorPoint = { latitude: 53.3955, longitude: -1.8774 };
const RIM_JUNCTION: OutdoorPoint = { latitude: 53.3973, longitude: -1.8762 };
/** Inland, south-east of the rim, toward the stream below the edge. */
const INLAND: OutdoorPoint = { latitude: 53.3948, longitude: -1.8720 };

function longestLegM(points: readonly OutdoorPoint[]): number {
  let worst = 0;
  for (let index = 1; index < points.length; index += 1) {
    worst = Math.max(worst, metresBetween(points[index - 1]!, points[index]!));
  }
  return worst;
}

function plan(points: OutdoorPoint[]) {
  return {
    points,
    distanceM: Math.max(1, Math.round(pathLengthM(points))),
    durationMinutes: 10,
    ascentM: null,
    descentM: null,
    elevationsM: null,
  };
}

describe('Kinder Downfall straight-leg wedge', () => {
  it('shows the old tail restore drawing a straight out-and-back across the moor', () => {
    const routed = [RIM_SOUTH, RIM_MID, RIM_JUNCTION];
    const chunk = [RIM_SOUTH, RIM_MID, INLAND, RIM_JUNCTION];
    const filled = stitchPlanWithSketchTail(plan(routed), chunk);
    expect(filled.keptDrawn).toBe(true);
    // Sparse corners: a long straight leg leaves the rim, then another comes back.
    expect(longestLegM(filled.plan.points)).toBeGreaterThan(200);
    expect(filled.plan.points.some((point) => metresBetween(point, INLAND) < 5)).toBe(true);
    const inlandAt = filled.plan.points.findIndex((point) => metresBetween(point, INLAND) < 5);
    expect(inlandAt).toBeGreaterThan(0);
    expect(metresBetween(filled.plan.points[inlandAt - 1]!, INLAND)).toBeGreaterThan(200);
    expect(metresBetween(INLAND, filled.plan.points[inlandAt + 1]!)).toBeGreaterThan(200);
  });

  it('does not put that long straight wedge back on the rim route', () => {
    const routed = [RIM_SOUTH, RIM_MID, RIM_JUNCTION];
    const chunk = [RIM_SOUTH, RIM_MID, INLAND, RIM_JUNCTION];
    const kept = keepShortSketchTail(plan(routed), chunk);
    expect(kept.keptDrawn).toBe(false);
    expect(kept.plan.points).toEqual(routed);
    expect(kept.plan.points.some((point) => metresBetween(point, INLAND) < 5)).toBe(false);
    expect(longestLegM(kept.plan.points)).toBeLessThan(250);
  });

  it('still allows a short straight stand-in, and refuses a long crow-flies chunk', () => {
    expect(DRAWN_SECTION_MAX_M).toBe(120);
    const short = [RIM_JUNCTION, { latitude: 53.3976, longitude: -1.8762 }];
    expect(pathLengthM(short)).toBeLessThan(DRAWN_SECTION_MAX_M);
    expect(drawnSectionAllowed(short)).toBe(true);
    const wedge = [RIM_JUNCTION, INLAND, RIM_JUNCTION];
    expect(pathLengthM(wedge)).toBeGreaterThan(400);
    expect(drawnSectionAllowed(wedge)).toBe(false);
  });

  it('re-routes a missed chunk onto the nearest path before any straight stand-in', () => {
    const fn = readFileSync('supabase/functions/outdoor-route/index.ts', 'utf8');
    expect(fn).toContain('routeChunkOrNearbyPath');
    expect(fn).toContain('keepShortSketchTail');
    expect(fn).toContain('drawnSectionAllowed');
    const retry = fn.slice(fn.indexOf('async function routeChunkOrNearbyPath'), fn.indexOf('async function routeChunks'));
    expect(retry).toContain('snapManyAll');
    expect(retry).toContain('splitChunkInHalf');
    const drawn = fn.slice(fn.indexOf('function sectionOrDrawn'), fn.indexOf('async function routeChunkOrNearbyPath'));
    expect(drawn).toContain('drawnSectionAllowed(chunk)');
    expect(drawn.indexOf('drawnSectionAllowed(chunk)')).toBeLessThan(drawn.indexOf('keepDrawnSection'));
  });
});
