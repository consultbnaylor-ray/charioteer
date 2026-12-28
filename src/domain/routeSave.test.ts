import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  clampOutdoorRouteRowForLegacyChecks,
  outdoorRouteFromDraft,
  outdoorRouteInsert,
  outdoorRouteSaveProblem,
  pathMetres,
  ROUTE_NEEDS_POINTS,
  savedRouteLegacyLimitRejected,
  sketchIsClosed,
  type OutdoorPoint,
} from '@/domain/outdoorRoute';
import { PLANNER_TITLE } from '@/domain/routeReset';
import { routeSaveView, routeTitleForSave } from '@/domain/routeSaveButton';
import { savedLineGeometry } from '@/domain/savedRouteLine';
import { ROUTE_NEEDS_NAME } from '@/domain/savedRoute';

/** Closed sketched loop around Edale / Kinder Scout / Upper Booth, like the reported save. */
function kinderLoop(): OutdoorPoint[] {
  const centre = { latitude: 53.368, longitude: -1.845 };
  const loop: OutdoorPoint[] = [];
  for (let index = 0; index <= 80; index += 1) {
    const angle = (index / 80) * Math.PI * 2;
    loop.push({
      latitude: centre.latitude + 0.028 * Math.sin(angle),
      longitude: centre.longitude + 0.042 * Math.cos(angle),
    });
  }
  return loop;
}

describe('saving a sketched circular loop', () => {
  const loop = kinderLoop();
  const distanceM = pathMetres(loop);
  const hikeMinutes = Math.round(distanceM / 55);

  it('keeps a closed Kinder-length loop with a custom name', () => {
    expect(loop.length).toBeGreaterThan(2);
    expect(sketchIsClosed(loop)).toBe(true);
    expect(distanceM).toBeGreaterThan(15_000);
    const saved = outdoorRouteFromDraft('route-kinder', {
      title: 'Kinder loop',
      kind: 'drawn',
      points: loop,
      durationMinutes: hikeMinutes,
      distanceM,
    });
    expect(saved).toMatchObject({
      title: 'Kinder loop',
      kind: 'drawn',
      distanceM,
      durationMinutes: hikeMinutes,
    });
    expect(saved?.points).toHaveLength(loop.length);
    expect(saved?.points[0]).toEqual(loop[0]);
    expect(saved?.points[saved.points.length - 1]).toEqual(loop[loop.length - 1]);
    expect(outdoorRouteSaveProblem({
      title: 'Kinder loop',
      kind: 'drawn',
      points: loop,
      durationMinutes: hikeMinutes,
      distanceM,
    })).toBeNull();
    const insert = outdoorRouteInsert('user-1', 'route-kinder', {
      title: 'Kinder loop',
      kind: 'drawn',
      points: loop,
      durationMinutes: hikeMinutes,
      distanceM,
    });
    expect(insert).toMatchObject({ title: 'Kinder loop', duration_minutes: hikeMinutes, distance_m: distanceM });
    expect(savedLineGeometry(loop)?.length).toBeGreaterThan(2);
  });

  it('saves the same loop when the name is the untouched default "My route"', () => {
    expect(PLANNER_TITLE).toBe('My route');
    expect(routeTitleForSave('My route')).toBe('My route');
    expect(routeTitleForSave('')).toBe('My route');
    expect(routeTitleForSave('   ')).toBe('My route');
    const saved = outdoorRouteFromDraft('route-default', {
      title: routeTitleForSave('My route'),
      kind: 'drawn',
      points: loop,
      durationMinutes: hikeMinutes,
      distanceM,
    });
    expect(saved?.title).toBe('My route');
    expect(saved?.points.length).toBeGreaterThan(2);
    const blank = outdoorRouteFromDraft('route-blank', {
      title: routeTitleForSave(''),
      kind: 'drawn',
      points: loop,
      durationMinutes: hikeMinutes,
      distanceM,
    });
    expect(blank?.title).toBe('My route');
    expect(routeSaveView({ saved: false, pending: false, title: '' }).disabled).toBe(false);
    expect(routeSaveView({ saved: false, pending: true, title: 'My route' }).disabled).toBe(true);
  });

  it('does not blame a valid named loop for missing points when the time is over 240 minutes', () => {
    expect(hikeMinutes).toBeGreaterThan(240);
    expect(outdoorRouteFromDraft('route-long', {
      title: 'My route',
      kind: 'drawn',
      points: loop,
      durationMinutes: hikeMinutes,
      distanceM,
    })?.durationMinutes).toBe(hikeMinutes);
    expect(outdoorRouteSaveProblem({
      title: 'My route',
      kind: 'drawn',
      points: loop,
      durationMinutes: hikeMinutes,
      distanceM,
    })).toBeNull();
  });

  it('separates a missing name from missing points', () => {
    expect(outdoorRouteSaveProblem({
      title: '  ',
      kind: 'drawn',
      points: loop,
      durationMinutes: 40,
      distanceM,
    })).toBe(ROUTE_NEEDS_NAME);
    expect(outdoorRouteSaveProblem({
      title: 'My route',
      kind: 'drawn',
      points: [loop[0]!],
      durationMinutes: 40,
      distanceM: 10,
    })).toBe(ROUTE_NEEDS_POINTS);
    expect(ROUTE_NEEDS_NAME).toBe('A route needs a name.');
    expect(ROUTE_NEEDS_POINTS).toBe('A route needs at least two points.');
    expect(ROUTE_NEEDS_POINTS).not.toMatch(/name/);
  });

  it('still fits a long save to the old 240 minute check until that migration is applied', () => {
    const row = outdoorRouteInsert('user-1', 'route-kinder', {
      title: 'My route',
      kind: 'drawn',
      points: loop,
      durationMinutes: hikeMinutes,
      distanceM,
    });
    expect(row?.duration_minutes).toBe(hikeMinutes);
    const clamped = clampOutdoorRouteRowForLegacyChecks(row ?? {});
    expect(clamped.duration_minutes).toBe(240);
    expect(clamped.distance_m).toBe(distanceM);
    expect(savedRouteLegacyLimitRejected('new row violates check constraint "outdoor_routes_duration_minutes_check"')).toBe(true);
    expect(savedRouteLegacyLimitRejected('permission denied for table outdoor_routes')).toBe(false);
  });

  it('wires Save this route to the snapped plan points and a default name', () => {
    const maker = readFileSync('src/ui/RouteMaker.tsx', 'utf8');
    const save = maker.slice(maker.indexOf('async function save()'), maker.indexOf('function beginOuting'));
    expect(save).toContain('routeTitleForSave(title, craving)');
    expect(save).toContain('points: plan.points');
    expect(save).toContain('durationMinutes: plan.durationMinutes');
    expect(save).toContain('if (!plan || saved || pending) return');
    expect(maker).toContain('pending={pending}');
    expect(maker).toContain('ROUTE_SAVED_WHERE');
    const repo = readFileSync('src/data/supabase-repository.ts', 'utf8');
    const demo = readFileSync('src/data/demo-repository.ts', 'utf8');
    expect(repo).toContain('outdoorRouteSaveProblem(input)');
    expect(demo).toContain('outdoorRouteSaveProblem(input)');
    expect(repo).not.toContain('A route needs a name and at least two points.');
    expect(demo).not.toContain('A route needs a name and at least two points.');
    const sql = readFileSync('supabase/migrations/20261228190000_outdoor_routes_long_save.sql', 'utf8');
    expect(sql).toContain('duration_minutes between 1 and 20160');
    expect(sql).toContain('distance_m between 0 and 2000000');
    expect(sql).not.toMatch(/^\s*grant /im);
    expect(sql).not.toMatch(/create policy/i);
  });
});
