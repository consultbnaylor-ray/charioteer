import { cleanPoints, metresBetween, pathMetres, type OutdoorPoint } from '@/domain/outdoorRoute';
import { metresPerPixel } from '@/domain/drawErase';
import type { RoutePlan } from '@/domain/findRoute';
import type { Tier } from '@/domain/tierLimits';
import { snapDrawnIntent, type IntentFit } from '@/domain/drawIntent';

/**
 * Redrawing a wiped gap.
 *
 * After the rubber, the green route is a few kept pieces in route order, with gaps where it
 * was wiped. A stroke drawn next is not "one more stroke on the end": it belongs in the gap
 * it was drawn across. This file finds that gap, pins the stroke's ends onto the loose ends,
 * and on Recalculate routes only the gaps (with whatever was drawn in them). The kept pieces
 * stay exactly as they were snapped.
 *
 * Build 156 sent every piece and the new stroke as one line in the order they sat in the
 * stack: kept piece A, kept piece B, then the new stroke. That line jumped straight across the
 * wiped gap from A to B, ran from the far end of B back to the new stroke, and closed the loop
 * from there, so the routed result had a triangle and cross-links. It also re-snapped the whole
 * route, which is how a good green line came back worse.
 *
 * Nothing here logs or sends a position. Pure, apart from `recalculateWiped`, which calls the
 * route service only for the gaps.
 */

/** A stroke end this close to a loose end on screen joins it. About a fingertip and a half. */
export const JOIN_NEAR_PX = 36;
/** Never less than this on the ground, so a zoomed-in redraw still finds the end. */
export const JOIN_NEAR_MIN_M = 25;
/** And never more, so a zoomed-out stroke does not grab an end across town. */
export const JOIN_NEAR_MAX_M = 400;
/** The reach used when the map could not say its zoom (the web map). */
export const WIPED_JOIN_DEFAULT_M = 40;
/** Ends closer than this already touch. */
export const TOUCH_M = 8;

/** How far a stroke end may be from a loose end and still join it, at this zoom. */
export function joinRadiusMetres(lat: number, zoom: number, radiusPx = JOIN_NEAR_PX): number {
  const perPixel = metresPerPixel(lat, zoom);
  if (!Number.isFinite(perPixel) || !(perPixel > 0)) return JOIN_NEAR_MIN_M;
  return Math.max(JOIN_NEAR_MIN_M, Math.min(JOIN_NEAR_MAX_M, perPixel * radiusPx));
}

function copy(points: readonly OutdoorPoint[]): OutdoorPoint[] {
  return cleanPoints(points).map((point) => ({ ...point }));
}

function first(line: readonly OutdoorPoint[]): OutdoorPoint {
  return line[0] as OutdoorPoint;
}

function last(line: readonly OutdoorPoint[]): OutdoorPoint {
  return line[line.length - 1] as OutdoorPoint;
}

export type WipedItem = { kind: 'kept' | 'added'; points: OutdoorPoint[] };

/**
 * Where a new piece goes in the chain, and which way round.
 * Cheapest insertion: the place where the piece adds the least extra straight-line distance.
 * A loop wraps from the last item to the first. An open route can also grow at either end.
 * Only neighbours in the chain are ever joined, never every end to every other end.
 */
function bestInsertion(
  chain: readonly WipedItem[],
  piece: readonly OutdoorPoint[],
  loop: boolean,
): { index: number; reversed: boolean } {
  const s = first(piece);
  const e = last(piece);
  const n = chain.length;
  if (n === 0) return { index: 0, reversed: false };
  let best = { index: n, reversed: false, cost: Number.POSITIVE_INFINITY };
  const consider = (index: number, reversed: boolean, cost: number) => {
    if (cost < best.cost - 1e-9) best = { index, reversed, cost };
  };
  const links = loop ? n : n - 1;
  for (let j = 0; j < links; j += 1) {
    const prev = chain[j] as WipedItem;
    const next = chain[(j + 1) % n] as WipedItem;
    const a = last(prev.points);
    const b = first(next.points);
    const base = n === 1 && loop ? 0 : metresBetween(a, b);
    consider(j + 1, false, metresBetween(a, s) + metresBetween(e, b) - base);
    consider(j + 1, true, metresBetween(a, e) + metresBetween(s, b) - base);
  }
  if (!loop) {
    const head = first((chain[0] as WipedItem).points);
    const tail = last((chain[n - 1] as WipedItem).points);
    consider(0, false, metresBetween(e, head));
    consider(0, true, metresBetween(s, head));
    consider(n, false, metresBetween(tail, s));
    consider(n, true, metresBetween(tail, e));
  }
  return { index: best.index, reversed: best.reversed };
}

/**
 * The drawing after a wipe, in route order: the kept green pieces as they are, with each
 * stroke drawn since put into the gap it was drawn across, the right way round.
 * Strokes are placed in the order they were drawn, so a gap redrawn in two goes in order.
 */
export function orderWipedDrawing(input: {
  kept: readonly (readonly OutdoorPoint[])[];
  added: readonly (readonly OutdoorPoint[])[];
  loop: boolean;
}): WipedItem[] {
  const chain: WipedItem[] = input.kept
    .map((line) => copy(line))
    .filter((line) => line.length >= 2)
    .map((points) => ({ kind: 'kept' as const, points }));
  for (const stroke of input.added) {
    const points = copy(stroke);
    if (points.length < 2) continue;
    const place = bestInsertion(chain, points, input.loop);
    chain.splice(place.index, 0, { kind: 'added', points: place.reversed ? points.reverse() : points });
  }
  return chain;
}

/** The loose ends of the chain: where one item stops and the next has not started. */
export function looseEnds(chain: readonly WipedItem[], loop: boolean): OutdoorPoint[] {
  const ends: OutdoorPoint[] = [];
  const n = chain.length;
  if (n === 0) return ends;
  const links = loop ? n : n - 1;
  for (let j = 0; j < links; j += 1) {
    const a = last((chain[j] as WipedItem).points);
    const b = first((chain[(j + 1) % n] as WipedItem).points);
    if (metresBetween(a, b) < TOUCH_M) continue;
    ends.push({ ...a }, { ...b });
  }
  if (!loop) {
    ends.push({ ...first((chain[0] as WipedItem).points) }, { ...last((chain[n - 1] as WipedItem).points) });
  }
  return ends;
}

/**
 * A stroke drawn after a wipe, with each end that lands near a loose end moved onto it,
 * so the pencil visibly joins the green line where it was wiped. Ends that are not near a
 * loose end are left as drawn. The two ends never pin onto the same loose end.
 */
export function pinStrokeToEnds(
  stroke: readonly OutdoorPoint[],
  ends: readonly OutdoorPoint[],
  radiusM: number,
): OutdoorPoint[] {
  const line = copy(stroke);
  if (line.length < 2 || ends.length === 0 || !(radiusM > 0)) return line;
  const nearest = (point: OutdoorPoint, skip: number): { index: number; metres: number } => {
    let best = { index: -1, metres: Number.POSITIVE_INFINITY };
    ends.forEach((end, index) => {
      if (index === skip) return;
      const metres = metresBetween(point, end);
      if (metres < best.metres) best = { index, metres };
    });
    return best;
  };
  const head = nearest(first(line), -1);
  const startHit = head.index >= 0 && head.metres <= radiusM ? head : null;
  const tail = nearest(last(line), startHit ? startHit.index : -1);
  const endHit = tail.index >= 0 && tail.metres <= radiusM ? tail : null;
  const pin = (hit: { index: number; metres: number }, atStart: boolean) => {
    const end = { ...(ends[hit.index] as OutdoorPoint) };
    if (hit.metres < 1) {
      if (atStart) line[0] = end;
      else line[line.length - 1] = end;
      return;
    }
    if (atStart) line.unshift(end);
    else line.push(end);
  };
  if (startHit) pin(startHit, true);
  if (endHit) pin(endHit, false);
  return line;
}

export type WipedPart =
  | { kind: 'kept'; points: OutdoorPoint[] }
  /** A gap to route: from one kept end, through anything drawn there, to the next kept end. */
  | { kind: 'fill'; points: OutdoorPoint[] };

function joinLine(line: OutdoorPoint[], next: readonly OutdoorPoint[]): OutdoorPoint[] {
  if (line.length === 0) return next.map((point) => ({ ...point }));
  const end = last(line);
  const start = next[0];
  const skip = start && metresBetween(end, start) < 1 ? 1 : 0;
  return [...line, ...next.slice(skip).map((point) => ({ ...point }))];
}

/** A snap that ends this close to the kept end is joined; a longer miss is not a straight chord. */
const FILL_JOIN_M = 40;

function fillFollowsDrawing(routed: readonly OutdoorPoint[], fill: readonly OutdoorPoint[]): boolean {
  if (routed.length < 2 || fill.length < 2) return false;
  return metresBetween(last(routed), last(fill)) > FILL_JOIN_M;
}

/**
 * Join a routed gap onto the line. A short miss to the kept end is closed.
 * A long miss follows the drawing for the remainder instead of a straight chord
 * across unrouted ground.
 */
function joinFill(line: OutdoorPoint[], routed: readonly OutdoorPoint[], fill: readonly OutdoorPoint[]): OutdoorPoint[] {
  let next = joinLine(line, routed);
  if (fill.length < 2 || next.length === 0) return next;
  const end = last(fill);
  const here = last(next);
  const gap = metresBetween(here, end);
  if (gap < 1) return next;
  if (gap <= FILL_JOIN_M) return joinLine(next, [end]);
  let best = 0;
  let bestM = Number.POSITIVE_INFINITY;
  fill.forEach((point, index) => {
    const metres = metresBetween(here, point);
    if (metres < bestM) {
      bestM = metres;
      best = index;
    }
  });
  return joinLine(next, fill.slice(best));
}

/**
 * What Recalculate routes after a wipe. Kept pieces pass through untouched. Each gap
 * between kept pieces becomes one fill: the kept end, any strokes drawn in that gap in
 * order, then the next kept start. A gap whose ends already touch needs no fill.
 * With nothing kept, the strokes in order are one fill, which is a fresh snap.
 */
export function wipedParts(chain: readonly WipedItem[], loop: boolean): WipedPart[] {
  const n = chain.length;
  if (n === 0) return [];
  const keptAt = chain.map((item, index) => (item.kind === 'kept' ? index : -1)).filter((index) => index >= 0);
  if (keptAt.length === 0) {
    let line: OutdoorPoint[] = [];
    for (const item of chain) line = joinLine(line, item.points);
    if (loop && line.length >= 2 && metresBetween(first(line), last(line)) >= TOUCH_M) line.push({ ...first(line) });
    return line.length >= 2 ? [{ kind: 'fill', points: line }] : [];
  }
  const parts: WipedPart[] = [];
  const pushFill = (line: OutdoorPoint[]) => {
    if (line.length < 2) return;
    if (pathMetres(line) < TOUCH_M) return;
    parts.push({ kind: 'fill', points: line });
  };
  // An open route: strokes before the first kept piece lead into it.
  const firstKept = keptAt[0] as number;
  const lastKept = keptAt[keptAt.length - 1] as number;
  if (!loop && firstKept > 0) {
    let line: OutdoorPoint[] = [];
    for (let index = 0; index < firstKept; index += 1) line = joinLine(line, (chain[index] as WipedItem).points);
    pushFill(joinLine(line, [first((chain[firstKept] as WipedItem).points)]));
  }
  for (let k = 0; k < keptAt.length; k += 1) {
    const at = keptAt[k] as number;
    parts.push({ kind: 'kept', points: (chain[at] as WipedItem).points.map((point) => ({ ...point })) });
    const nextAt = keptAt[k + 1];
    if (nextAt == null && !loop) break;
    const target = nextAt ?? (keptAt[0] as number);
    let line: OutdoorPoint[] = [{ ...last((chain[at] as WipedItem).points) }];
    // Walk the strokes between this kept piece and the next, wrapping for a loop.
    let index = (at + 1) % n;
    let guard = 0;
    while (index !== target && guard < n) {
      line = joinLine(line, (chain[index] as WipedItem).points);
      index = (index + 1) % n;
      guard += 1;
    }
    line = joinLine(line, [first((chain[target] as WipedItem).points)]);
    pushFill(line);
  }
  // An open route: strokes after the last kept piece lead on from it.
  if (!loop && lastKept < n - 1) {
    let line: OutdoorPoint[] = [{ ...last((chain[lastKept] as WipedItem).points) }];
    for (let index = lastKept + 1; index < n; index += 1) line = joinLine(line, (chain[index] as WipedItem).points);
    pushFill(line);
  }
  return parts;
}

/** The whole drawing's length: kept green, plus every stroke not snapped yet, plus the finger. */
export function wholeSketchMetres(input: {
  kept: readonly (readonly OutdoorPoint[])[];
  raw: readonly (readonly OutdoorPoint[])[];
}): number {
  let total = 0;
  for (const line of input.kept) total += pathMetres(cleanPoints(line));
  for (const line of input.raw) total += pathMetres(cleanPoints(line));
  return total;
}

const FIT_ORDER: Record<IntentFit, number> = { close: 0, near: 1, round: 2 };

export type WipedRecalcResult =
  | {
    ok: true;
    points: OutdoorPoint[];
    /** The plan the route figures come from: the first routed fill (or the previous plan). */
    plan: RoutePlan;
    fit: IntentFit;
    drawnM: number;
    routeM: number;
    keptDrawn: boolean;
    /** Route calls made. One per gap. */
    calls: number;
  }
  | { ok: false; limit: true }
  | { ok: false; limit: false; error: unknown };

/**
 * Recalculate after a wipe. The kept pieces stay exactly as they were snapped; each gap,
 * with what was drawn in it, is routed on its own from one loose end to the other, and the
 * results are stitched into the kept pieces in route order.
 */
export async function recalculateWiped(input: {
  parts: readonly WipedPart[];
  previous: RoutePlan | null;
  tier?: Tier | null;
  send: (waypoints: readonly OutdoorPoint[]) => Promise<RoutePlan>;
}): Promise<WipedRecalcResult> {
  let line: OutdoorPoint[] = [];
  let fit: IntentFit = 'close';
  let keptDrawn = false;
  let calls = 0;
  let drawnM = 0;
  let base: RoutePlan | null = input.previous;
  for (const part of input.parts) {
    if (part.kind === 'kept') {
      line = joinLine(line, part.points);
      drawnM += pathMetres(part.points);
      continue;
    }
    const result = await snapDrawnIntent({ strokes: [part.points], anchor: null, closeLoop: false, tier: input.tier, send: input.send });
    if (!result.ok) {
      if (result.limit) return { ok: false, limit: true };
      // A fill too short to route (two ends a few metres apart) is joined straight.
      if (result.error instanceof Error && result.error.message === 'short') {
        line = joinLine(line, part.points);
        drawnM += pathMetres(part.points);
        continue;
      }
      return { ok: false, limit: false, error: result.error };
    }
    calls += result.calls;
    drawnM += result.drawnM;
    if (FIT_ORDER[result.fit] > FIT_ORDER[fit]) fit = result.fit;
    if (result.keptDrawn) keptDrawn = true;
    if (!base) base = result.plan;
    // The routed fill runs from one loose end to the other, so the kept pieces join on either side.
    if (fillFollowsDrawing(result.points, part.points)) keptDrawn = true;
    line = joinFill(line, result.points, part.points);
  }
  const points = copy(line);
  if (points.length < 2 || !base) return { ok: false, limit: false, error: new Error('short') };
  return {
    ok: true,
    points,
    plan: base,
    fit,
    drawnM: Math.round(drawnM),
    routeM: Math.round(pathMetres(points)),
    keptDrawn,
    calls,
  };
}
