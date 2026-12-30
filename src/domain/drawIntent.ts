import { combineDrawStrokes } from '@/domain/drawStroke';
import { appendUncoveredSketchTail, routeOverTierLimit } from '@/domain/routeLengthLimit';
import type { Tier } from '@/domain/tierLimits';
import {
  adoptSnappedLine,
  ROUTE_BAD_REQUEST,
  ROUTE_NO_PATH,
  ROUTE_UNAVAILABLE,
  unmatchedDrawnPlan,
  type RouteMode,
  type RoutePlan,
  type RouteShape,
} from '@/domain/findRoute';
import {
  cleanPoints,
  closeSketchIfLoop,
  densifyLine,
  formatWalkDistance,
  hausdorffMetres,
  metresBetween,
  pathMetres,
  removeRouteSpurs,
  simplifySketch,
  sketchIsClosed,
  snapFollowsSketch,
  SKETCH_EPSILON_M,
  SPUR_MAX_M,
  SPUR_WITHIN_M,
  type OutdoorPoint,
} from '@/domain/outdoorRoute';
/**
 * Drawn route, intent first.
 *
 * A drawing is a rough idea of where someone wants to go, not a line to trace. It may cross
 * a river, a field or a row of houses. So the drawing becomes a handful of intent points:
 * the start, the end, the turns and the far ends of a loop. The route service gets those
 * points in one call and finds the real walkable way between them. Where the drawing crossed
 * a river, the route goes over the nearest bridge on its own. The line on the map is always
 * the service's path geometry, never a straight pencil line.
 *
 * When the first answer strays a long way from the drawing, the same drawing is asked once
 * more with half as many points (fewer forced turns, fewer detours), and the answer closer
 * to the drawing is kept. No AI service is used, and nothing is charged.
 */

/** About one intent point per this many metres of drawing. */
export const INTENT_SPACING_M = 350;
export const INTENT_POINTS_MIN = 4;
/** Enough for a long Pro route at about one point per 350 m. The server splits the call. */
export const INTENT_POINTS_MAX = 1_000;
/** A wobble or a corner smaller than this is not a turn the person meant. */
export const INTENT_WOBBLE_M = 40;
/** Kept for tests. The phone now sends the whole drawing in one request; the server splits it. */
export const INTENT_CALL_MAX_M = 15_000;
/** Within this, and not much longer, the route is "near" the drawing. */
export const INTENT_NEAR_M = 400;
export const INTENT_NEAR_RATIO = 1.3;
export const INTENT_NEAR_EXTRA_M = 300;

export type IntentFit = 'close' | 'near' | 'round';

export type DrawIntentResult =
  | {
    ok: true;
    points: OutdoorPoint[];
    plan: RoutePlan;
    /** close: on the drawing. near: a street or so away. round: goes a different way, such as round to a bridge. */
    fit: IntentFit;
    drawnM: number;
    routeM: number;
    /** Route calls made from the phone. */
    calls: number;
    /** True when an unsnapped end of the drawing was kept on the line. */
    keptDrawn: boolean;
  }
  | { ok: false; limit: true }
  | { ok: false; limit: false; error: unknown };

function copy(point: OutdoorPoint): OutdoorPoint {
  return { latitude: point.latitude, longitude: point.longitude };
}

/**
 * The whole drawing as one line: the blue dot (when it is the start and is not already
 * under the first stroke), then every stroke in order. A loop ends where it began.
 */
export function intentLine(
  strokes: readonly (readonly OutdoorPoint[])[],
  anchor: OutdoorPoint | null,
  closeLoop = false,
): OutdoorPoint[] {
  const drawn = combineDrawStrokes(strokes);
  if (drawn.length < 2) return drawn;
  const line = [...drawn];
  const first = line[0]!;
  if (anchor && Number.isFinite(anchor.latitude) && Number.isFinite(anchor.longitude) && metresBetween(anchor, first) >= 8) {
    line.unshift(copy(anchor));
  }
  if (closeLoop) {
    const start = line[0]!;
    const last = line[line.length - 1]!;
    if (metresBetween(start, last) >= 8) line.push(copy(start));
    else line[line.length - 1] = copy(start);
  }
  return line;
}

/** How many intent points a drawing of this length gets. */
export function intentBudget(lengthM: number): number {
  if (!Number.isFinite(lengthM) || lengthM <= 0) return INTENT_POINTS_MIN;
  return Math.min(INTENT_POINTS_MAX, Math.max(INTENT_POINTS_MIN, Math.round(lengthM / INTENT_SPACING_M)));
}

/**
 * The turning points of the drawing: Douglas-Peucker, tightened until it fits the budget.
 * The start, the end and the far ends of a loop are what survive first.
 */
export function intentPoints(line: readonly OutdoorPoint[], cap?: number): OutdoorPoint[] {
  const clean = cleanPoints(line);
  if (clean.length <= 2) return clean.map(copy);
  const budget = Math.max(2, Math.round(cap ?? intentBudget(pathMetres(clean))));
  const points = simplifySketch(clean, INTENT_WOBBLE_M, budget).map(copy);
  // A closed loop simplifies to start and end on the same spot. Keep its far side.
  if (points.length === 2 && metresBetween(points[0]!, points[1]!) < 8) {
    let far = 0;
    let farM = 0;
    clean.forEach((point, index) => {
      const metres = metresBetween(clean[0]!, point);
      if (metres > farM) {
        farM = metres;
        far = index;
      }
    });
    if (far > 0) return [points[0]!, copy(clean[far]!), points[1]!];
  }
  return points;
}

/** The first try, then one with about half as many points as the first try used. Duplicates are dropped. */
export function intentPointSets(line: readonly OutdoorPoint[]): OutdoorPoint[][] {
  const budget = intentBudget(pathMetres(cleanPoints(line)));
  const sets: OutdoorPoint[][] = [];
  const seen = new Set<string>();
  const first = intentPoints(line, budget);
  for (const cap of [budget, Math.max(3, Math.floor(first.length / 2))]) {
    const points = cap === budget ? first : intentPoints(line, cap);
    if (points.length < 2) continue;
    const key = points.map((point) => `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`).join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    sets.push(points);
  }
  return sets;
}

/** Splits the intent points so each call covers at most `INTENT_CALL_MAX_M` of drawing. Ends are shared. */
export function intentCalls(points: readonly OutdoorPoint[], maxM = INTENT_CALL_MAX_M): OutdoorPoint[][] {
  const calls: OutdoorPoint[][] = [];
  let current: OutdoorPoint[] = [];
  let since = 0;
  for (const point of points) {
    const last = current[current.length - 1];
    const leg = last ? metresBetween(last, point) : 0;
    if (last && current.length >= 2 && since + leg > maxM) {
      calls.push(current);
      current = [copy(last)];
      since = 0;
    }
    current.push(copy(point));
    since += leg;
  }
  if (current.length >= 2) calls.push(current);
  return calls;
}

function tooLong(line: readonly OutdoorPoint[], tier: Tier | null): boolean {
  return routeOverTierLimit(pathMetres(line), tier);
}

function segmentMetres(point: OutdoorPoint, start: OutdoorPoint, end: OutdoorPoint): number {
  const cos = Math.cos((start.latitude * Math.PI) / 180);
  const px = (point.longitude - start.longitude) * 111_320 * cos;
  const py = (point.latitude - start.latitude) * 111_320;
  const ex = (end.longitude - start.longitude) * 111_320 * cos;
  const ey = (end.latitude - start.latitude) * 111_320;
  const length = ex * ex + ey * ey;
  const t = length < 1 ? 0 : Math.max(0, Math.min(1, (px * ex + py * ey) / length));
  return Math.hypot(px - t * ex, py - t * ey);
}

/**
 * How far the drawing gets from the route: the worst place the person drew that the route
 * does not reach. A route that goes round to a bridge is not penalised here, only by its length.
 */
export function intentMissM(line: readonly OutdoorPoint[], routed: readonly OutdoorPoint[]): number {
  const drawn = densifyLine(line, 40);
  const route = densifyLine(routed, 40);
  if (route.length < 2) return Number.POSITIVE_INFINITY;
  let worst = 0;
  for (const point of drawn) {
    let best = Number.POSITIVE_INFINITY;
    for (let index = 1; index < route.length; index += 1) {
      best = Math.min(best, segmentMetres(point, route[index - 1]!, route[index]!));
    }
    worst = Math.max(worst, best);
  }
  return worst;
}

/** How well a route matches the drawing. Lower is better. */
export function intentScore(line: readonly OutdoorPoint[], routed: readonly OutdoorPoint[]): number {
  const drawnM = pathMetres(line);
  const routeM = pathMetres(routed);
  // Reaching the places drawn matters most. Extra length costs a tenth as much.
  return intentMissM(line, routed) + Math.max(0, routeM - drawnM) * 0.1;
}

export function intentFit(line: readonly OutdoorPoint[], routed: readonly OutdoorPoint[]): IntentFit {
  if (snapFollowsSketch(line, routed)) return 'close';
  const drawnM = pathMetres(line);
  const routeM = pathMetres(routed);
  const offM = hausdorffMetres(densifyLine(line, 40), densifyLine(routed, 40));
  if (offM <= INTENT_NEAR_M && routeM <= Math.max(drawnM * INTENT_NEAR_RATIO, drawnM + INTENT_NEAR_EXTRA_M)) return 'near';
  return 'round';
}

/** A call the service answered without a route. Fewer points may still work. */
function worthFewerPoints(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const message = (error as { message?: unknown }).message;
  return message === ROUTE_UNAVAILABLE || message === ROUTE_NO_PATH || message === ROUTE_BAD_REQUEST;
}

function joinRouted(line: OutdoorPoint[], next: readonly OutdoorPoint[]): OutdoorPoint[] {
  const added = next.map(copy);
  if (line.length === 0) return added;
  const end = line[line.length - 1]!;
  const start = added[0];
  const skip = start && metresBetween(end, start) < 8 ? 1 : 0;
  return [...line, ...added.slice(skip)];
}

function combine(plans: readonly RoutePlan[]): RoutePlan {
  const last = plans[plans.length - 1]!;
  if (plans.length === 1) return last;
  const sum = (pick: (plan: RoutePlan) => number | null | undefined): number | null => {
    let total = 0;
    for (const plan of plans) {
      const value = pick(plan);
      if (value == null || !Number.isFinite(value)) return null;
      total += value;
    }
    return total;
  };
  return {
    ...last,
    distanceM: Math.max(1, sum((plan) => plan.distanceM) ?? 1),
    durationMinutes: Math.max(1, sum((plan) => plan.durationMinutes) ?? 1),
    ascentM: sum((plan) => plan.ascentM),
    descentM: sum((plan) => plan.descentM),
    elevationsM: null,
    maxGradientPct: null,
    averageGradientPct: null,
  };
}

type Candidate = { points: OutdoorPoint[]; plan: RoutePlan; score: number; fit: IntentFit; keptDrawn: boolean };

/**
 * The drawing, made into the best real route the service can find.
 * One call for most drawings, two when the first answer strays a long way.
 * Refused only when no route comes back at all.
 */
export async function snapDrawnIntent(input: {
  strokes: readonly (readonly OutdoorPoint[])[];
  anchor: OutdoorPoint | null;
  closeLoop?: boolean;
  /** The person's plan. No plan is treated as Standard. */
  tier?: Tier | null;
  send: (waypoints: readonly OutdoorPoint[]) => Promise<RoutePlan>;
}): Promise<DrawIntentResult> {
  const line = intentLine(input.strokes, input.anchor, input.closeLoop === true);
  if (line.length < 2 || pathMetres(line) < 8) return { ok: false, limit: false, error: new Error('short') };
  if (tooLong(line, input.tier ?? 'standard')) return { ok: false, limit: true };
  const sets = intentPointSets(line);
  if (sets.length === 0) return { ok: false, limit: false, error: new Error('short') };
  let calls = 0;
  let best: Candidate | null = null;
  let lastError: unknown = null;
  for (const set of sets) {
    const plans: RoutePlan[] = [];
    let joined: OutdoorPoint[] = [];
    let failed = false;
    // One request. The edge function splits a long drawing into provider-sized sections.
    calls += 1;
    try {
      const plan = await input.send(set);
      plans.push(plan);
      joined = joinRouted(joined, plan.points);
    } catch (error) {
      if (!worthFewerPoints(error)) return { ok: false, limit: false, error };
      lastError = error;
      failed = true;
    }
    if (failed || plans.length === 0 || joined.length < 2) continue;
    // Out-and-back stubs to a point that sat off the paths are dropped, unless the drawing went there and back too.
    const cleaned = removeRouteSpurs(joined, SPUR_WITHIN_M, SPUR_MAX_M, line);
    const snapped = cleaned.length >= 2 ? cleaned : joined;
    const filled = appendUncoveredSketchTail(snapped, line);
    const points = filled.points;
    const candidate: Candidate = {
      points,
      plan: adoptSnappedLine(combine(plans), points),
      score: intentScore(line, points),
      fit: intentFit(line, points),
      keptDrawn: filled.keptDrawn,
    };
    if (!best || candidate.score < best.score) best = candidate;
    if (best.fit === 'close') break;
  }
  if (!best) return { ok: false, limit: false, error: lastError ?? new Error(ROUTE_NO_PATH) };
  return {
    ok: true,
    points: best.points,
    plan: best.plan,
    fit: best.fit,
    drawnM: Math.round(pathMetres(line)),
    routeM: Math.round(pathMetres(best.points)),
    calls,
    keptDrawn: best.keptDrawn,
  };
}

/** The note when the route goes a different way from the drawing. Only figures the line supports. */
export function intentRoundNote(drawnM: number, routeM: number): string {
  return `Snapped to the nearest real route. Where your line had no path, it goes round by other paths: ${formatWalkDistance(drawnM)} drawn, ${formatWalkDistance(routeM)} route.`;
}

/** Shown once the green tick has kept the drawing as the route. */
export const DRAW_FOLLOWS_LINE =
  'Route follows your drawing. Trace the dashed paths for the best line.';

/** Long enough that a hill loop keeps its shape. Wobble under SKETCH_EPSILON_M is dropped. */
const DRAWN_ROUTE_POINT_CAP = 20_000;

export type DrawnRouteResult =
  | { ok: true; points: OutdoorPoint[]; plan: RoutePlan; drawnM: number; routeM: number; largeGap: boolean }
  | { ok: false; limit: true }
  | { ok: false; limit: false; error: unknown };

/**
 * A gap this short between one stroke and the next is treated as the same line.
 * 250 m is the floor used when the finger samples are close together. Zoomed-out
 * drawing lifts the reach from the sample spacing, so a small on-screen break
 * is still one line. A larger gap is still joined, and the person is told.
 */
export const STROKE_JOIN_M = 250;
/** Finger samples sit about this many pixels apart. Join reach is a fingertip of those samples. */
const JOIN_SAMPLE_PX = 12;
const MEET_SAMPLE_PX = 5;
const WINDOW_SAMPLE_PX = 10;
const JOIN_REACH_MIN_M = 25;
const JOIN_REACH_MAX_M = 1_500;
const MEET_REACH_MAX_M = 400;
const WINDOW_REACH_MAX_M = 1_200;
/** A scribble shorter than this is dropped unless it bridges two other strokes. */
const TINY_STROKE_M = 20;

/** Shown when a gap wider than the join reach was still joined. Saving stays available. */
export const DRAW_LARGE_GAP =
  'Some strokes were far apart, so the route joins them with a straight line.';

/**
 * Finger-restart overlap at a joint only. Kept for the #204 tests.
 * The joiner now looks a little further: up to 400 m, or 25% of the stroke,
 * whichever is shorter, so a short dangling end past the real join is dropped.
 */
export const JOINT_OVERLAP_M = 80;
/** Furthest a joint may look back along the previous stroke, or forward along the next. */
export const JOINT_WINDOW_M = 400;
/** And never more than this share of that stroke, so a short stroke is not eaten. */
export const JOINT_WINDOW_SHARE = 0.25;
/** The two strokes count as meeting only when the closest pair is this near. */
export const JOINT_MEET_M = 40;

function copyPoint(point: OutdoorPoint): OutdoorPoint {
  return { latitude: point.latitude, longitude: point.longitude };
}

function cleanStroke(stroke: readonly OutdoorPoint[]): OutdoorPoint[] {
  return cleanPoints(stroke).map(copyPoint);
}

function jointWindowM(strokeM: number, windowM = JOINT_WINDOW_M): number {
  if (!(strokeM > 0)) return windowM;
  return Math.min(windowM, strokeM * JOINT_WINDOW_SHARE);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Typical gap between finger samples, used as a stand-in for the zoom. */
function medianSampleM(strokes: readonly (readonly OutdoorPoint[])[]): number {
  const gaps: number[] = [];
  for (const stroke of strokes) {
    for (let index = 1; index < stroke.length; index += 1) {
      const gap = metresBetween(stroke[index - 1]!, stroke[index]!);
      if (gap > 0.2) gaps.push(gap);
    }
  }
  if (gaps.length === 0) return 20;
  gaps.sort((left, right) => left - right);
  return gaps[Math.floor(gaps.length / 2)] ?? 20;
}

type JoinScale = { joinM: number; meetM: number; windowM: number };

function joinScale(strokes: readonly (readonly OutdoorPoint[])[], joinM: number): JoinScale {
  const sample = medianSampleM(strokes);
  const reach = clamp(sample * JOIN_SAMPLE_PX, JOIN_REACH_MIN_M, JOIN_REACH_MAX_M);
  return {
    joinM: Math.max(joinM, reach),
    meetM: Math.max(JOINT_MEET_M, Math.min(MEET_REACH_MAX_M, sample * MEET_SAMPLE_PX)),
    windowM: Math.max(JOINT_WINDOW_M, Math.min(WINDOW_REACH_MAX_M, sample * WINDOW_SAMPLE_PX)),
  };
}

function localMetres(point: OutdoorPoint, origin: OutdoorPoint): { x: number; y: number } {
  const cos = Math.cos((origin.latitude * Math.PI) / 180);
  return {
    x: (point.longitude - origin.longitude) * 111_320 * cos,
    y: (point.latitude - origin.latitude) * 111_320,
  };
}

function localDistanceM(a: OutdoorPoint, b: OutdoorPoint): number {
  const delta = localMetres(a, b);
  return Math.hypot(delta.x, delta.y);
}

function pointToSegmentM(point: OutdoorPoint, start: OutdoorPoint, end: OutdoorPoint): number {
  const p = localMetres(point, start);
  const e = localMetres(end, start);
  const length = e.x * e.x + e.y * e.y;
  const t = length < 1 ? 0 : Math.max(0, Math.min(1, (p.x * e.x + p.y * e.y) / length));
  return Math.hypot(p.x - t * e.x, p.y - t * e.y);
}

function closestOnLine(
  point: OutdoorPoint,
  line: readonly OutdoorPoint[],
): { index: number; metres: number } {
  let best = { index: 0, metres: Number.POSITIVE_INFINITY };
  if (line.length === 0) return best;
  best = { index: 0, metres: localDistanceM(point, line[0]!) };
  for (let index = 1; index < line.length; index += 1) {
    const metres = pointToSegmentM(point, line[index - 1]!, line[index]!);
    if (metres < best.metres) {
      const nearerStart = localDistanceM(point, line[index - 1]!) <= localDistanceM(point, line[index]!);
      best = { index: nearerStart ? index - 1 : index, metres };
    }
  }
  return best;
}

function sampledLine(line: readonly OutdoorPoint[], stepM: number): OutdoorPoint[] {
  if (line.length <= 2) return line.map(copyPoint);
  const out: OutdoorPoint[] = [copyPoint(line[0]!)];
  let walked = 0;
  for (let index = 1; index < line.length; index += 1) {
    walked += localDistanceM(line[index - 1]!, line[index]!);
    if (walked >= stepM) {
      out.push(copyPoint(line[index]!));
      walked = 0;
    }
  }
  const last = line[line.length - 1]!;
  const tail = out[out.length - 1]!;
  if (tail.latitude !== last.latitude || tail.longitude !== last.longitude) out.push(copyPoint(last));
  return out;
}

/** The stretch of line near `point`, so overlap checks stay cheap on a long route. */
function nearbyTail(line: readonly OutdoorPoint[], point: OutdoorPoint, reachM: number): OutdoorPoint[] {
  if (line.length <= 2) return line.map(copyPoint);
  let start = line.length - 1;
  let walked = 0;
  while (start > 0 && walked < reachM) {
    walked += localDistanceM(line[start - 1]!, line[start]!);
    start -= 1;
  }
  const hit = closestOnLine(point, line);
  const from = Math.max(0, Math.min(start, hit.index - 2));
  return line.slice(from).map(copyPoint);
}

function shareNearLine(side: readonly OutdoorPoint[], line: readonly OutdoorPoint[], meetM: number): number {
  if (side.length === 0) return 1;
  const sample = sampledLine(side, Math.max(meetM, 20));
  const against = sampledLine(nearbyTail(line, side[0]!, pathMetres(side) + meetM * 2), Math.max(meetM, 25));
  let hit = 0;
  for (const point of sample) {
    if (closestOnLine(point, against).metres <= meetM) hit += 1;
  }
  return hit / sample.length;
}

/**
 * When the current end lands in the middle of the next stroke, keep the side
 * that leaves the line already drawn. The side that retraces that line is overlap.
 */
function overlapContinuation(
  stroke: readonly OutdoorPoint[],
  index: number,
  line: readonly OutdoorPoint[],
  meetM: number,
): OutdoorPoint[] | null {
  const left = stroke.slice(0, index + 1).reverse().map(copyPoint);
  const right = stroke.slice(index).map(copyPoint);
  const leftShare = left.length >= 2 ? shareNearLine(left, line, meetM) : 1;
  const rightShare = right.length >= 2 ? shareNearLine(right, line, meetM) : 1;
  if (leftShare >= 0.7 && rightShare < 0.7 && right.length >= 2) return right;
  if (rightShare >= 0.7 && leftShare < 0.7 && left.length >= 2) return left;
  return null;
}

/** Drop a tiny scribble that does not bridge two other strokes. */
function withoutTinyStrokes(
  strokes: readonly OutdoorPoint[][],
  reachM: number,
): OutdoorPoint[][] {
  const long = strokes.filter((stroke) => pathMetres(stroke) >= TINY_STROKE_M);
  if (long.length === 0) return strokes.map((stroke) => stroke.map(copyPoint));
  return strokes.filter((stroke, index) => {
    if (pathMetres(stroke) >= TINY_STROKE_M) return true;
    const others = strokes.filter((_, other) => other !== index);
    const startNear = others.filter((other) => closestOnLine(stroke[0]!, other).metres <= reachM);
    const endNear = others.filter((other) => closestOnLine(stroke[stroke.length - 1]!, other).metres <= reachM);
    if (startNear.length === 0 || endNear.length === 0) return false;
    const sameOnly = startNear.length === 1 && endNear.length === 1 && startNear[0] === endNear[0];
    return !sameOnly;
  }).map((stroke) => stroke.map(copyPoint));
}

type Piece = { points: OutdoorPoint[]; order: number };

function attachChoice(
  line: readonly OutdoorPoint[],
  end: OutdoorPoint,
  stroke: readonly OutdoorPoint[],
  meetM: number,
  reachM: number,
): { points: OutdoorPoint[]; cost: number } {
  const forward = stroke.map(copyPoint);
  const backward = [...forward].reverse();
  const endF = metresBetween(end, forward[0]!);
  const endB = metresBetween(end, backward[0]!);
  const oriented = endB + 1 < endF ? backward : forward;
  const endpointCost = Math.min(endF, endB);
  if (endpointCost <= meetM) return { points: oriented, cost: endpointCost };
  const along = closestOnLine(end, stroke);
  if (along.metres + 5 < endpointCost && along.metres <= reachM) {
    const continued = overlapContinuation(stroke, along.index, line, meetM);
    if (continued) return { points: continued, cost: along.metres };
  }
  return { points: oriented, cost: endpointCost };
}

/**
 * Put strokes into travel order. A later stroke that fills a gap is inserted
 * between the pieces it meets, and a stroke drawn backwards is turned round.
 */
function orderStrokePieces(
  strokes: readonly OutdoorPoint[][],
  meetM: number,
  reachM: number,
): OutdoorPoint[][] {
  if (strokes.length === 0) return [];
  const remaining: Piece[] = strokes.map((points, order) => ({ points, order }));
  const first = remaining.shift()!;
  const ordered: OutdoorPoint[][] = [first.points.map(copyPoint)];
  let line = ordered[0]!.map(copyPoint);
  while (remaining.length > 0) {
    const end = line[line.length - 1]!;
    let bestIndex = 0;
    let bestCost = Number.POSITIVE_INFINITY;
    let bestOrder = Number.POSITIVE_INFINITY;
    let bestPoints = remaining[0]!.points;
    for (let index = 0; index < remaining.length; index += 1) {
      const piece = remaining[index]!;
      const choice = attachChoice(line, end, piece.points, meetM, reachM);
      const closer = choice.cost < bestCost - 1;
      const sameAndEarlier = Math.abs(choice.cost - bestCost) <= 1 && piece.order < bestOrder;
      if (closer || sameAndEarlier) {
        bestIndex = index;
        bestCost = choice.cost;
        bestOrder = piece.order;
        bestPoints = choice.points;
      }
    }
    remaining.splice(bestIndex, 1);
    ordered.push(bestPoints);
    for (const point of bestPoints) line.push(copyPoint(point));
  }
  return ordered;
}

type LineHit = { index: number; point: OutdoorPoint; alongFromEndM: number };

/** Places on `line` within `windowM` of its end, including the end itself. */
function tailHits(line: readonly OutdoorPoint[], windowM: number): LineHit[] {
  const hits: LineHit[] = [];
  if (line.length === 0) return hits;
  hits.push({ index: line.length - 1, point: copyPoint(line[line.length - 1]!), alongFromEndM: 0 });
  let walked = 0;
  for (let index = line.length - 1; index > 0; index -= 1) {
    const start = line[index - 1]!;
    const end = line[index]!;
    const leg = metresBetween(start, end);
    const next = walked + leg;
    if (walked < windowM) {
      hits.push({ index: index - 1, point: copyPoint(start), alongFromEndM: next });
    }
    walked = next;
    if (walked >= windowM) break;
  }
  return hits;
}

type HeadHit = { index: number; point: OutdoorPoint; alongFromStartM: number };

/** Places on `stroke` within `windowM` of its start, including the start itself. */
function headHits(stroke: readonly OutdoorPoint[], windowM: number): HeadHit[] {
  const hits: HeadHit[] = [];
  if (stroke.length === 0) return hits;
  hits.push({ index: 0, point: copyPoint(stroke[0]!), alongFromStartM: 0 });
  let walked = 0;
  for (let index = 1; index < stroke.length; index += 1) {
    walked += metresBetween(stroke[index - 1]!, stroke[index]!);
    hits.push({ index, point: copyPoint(stroke[index]!), alongFromStartM: walked });
    if (walked >= windowM) break;
  }
  return hits;
}

/**
 * Closest pair between the end of the line so far and the start of the next
 * stroke, looking only inside each joint window. A long overshoot past that
 * window stays, because it is no longer a short dangling end.
 */
function closestJoint(
  line: readonly OutdoorPoint[],
  stroke: readonly OutdoorPoint[],
  lineWindowM: number,
  strokeWindowM: number,
): { lineIndex: number; strokeIndex: number; metres: number } | null {
  const tail = tailHits(line, lineWindowM);
  const head = headHits(stroke, strokeWindowM);
  if (tail.length === 0 || head.length === 0) return null;
  let best: { lineIndex: number; strokeIndex: number; metres: number } | null = null;
  for (const left of tail) {
    for (const right of head) {
      const metres = metresBetween(left.point, right.point);
      if (!best || metres < best.metres - 0.5) best = { lineIndex: left.index, strokeIndex: right.index, metres };
    }
  }
  return best;
}

/** Drop the dangling tail after the join. The join point itself stays. */
function cutTail(line: OutdoorPoint[], index: number): OutdoorPoint[] {
  if (index >= line.length - 1) return line;
  const kept = line.slice(0, index + 1);
  return kept.length >= 2 ? kept : line;
}

/** Drop the dangling head before the join. The join point itself stays. */
function cutHead(stroke: OutdoorPoint[], index: number): OutdoorPoint[] {
  if (index <= 0) return stroke;
  const kept = stroke.slice(index);
  return kept.length >= 2 ? kept : stroke;
}

export type JoinedDrawing = {
  points: OutdoorPoint[];
  /** True when at least one gap was wider than the join reach. */
  largeGap: boolean;
  /** Gap treated as the same line, in metres, after zoom scaling. */
  joinM: number;
};

/**
 * Strokes made into one continuous line.
 * A later stroke that fills a gap is placed between the pieces it meets.
 * Each stroke may be reversed when that makes the join shorter. Overlap at a
 * joint is treated as one line. At each joint the closest pair inside the
 * joint windows is used, and only the short dangling ends beyond that pair
 * are dropped. A deliberate retrace, crossing, or second lap stays, and its
 * distance counts. A wide gap is still joined.
 */
export function joinDrawnStrokes(
  strokes: readonly (readonly OutdoorPoint[])[],
  joinM = STROKE_JOIN_M,
): JoinedDrawing {
  const cleaned = strokes.map(cleanStroke).filter((stroke) => stroke.length >= 2);
  const scale = joinScale(cleaned, Math.max(1, joinM));
  const pieces = withoutTinyStrokes(cleaned, scale.joinM);
  const ordered = orderStrokePieces(pieces, scale.meetM, scale.joinM);
  let line: OutdoorPoint[] = [];
  let previousStrokeM = 0;
  let largeGap = false;
  for (const raw of ordered) {
    const nextStroke = raw.map(copyPoint);
    if (nextStroke.length < 2) continue;
    if (line.length < 2) {
      line = nextStroke;
      previousStrokeM = pathMetres(nextStroke);
      continue;
    }
    const forward = nextStroke;
    const backward = [...nextStroke].reverse();
    const lineWindow = jointWindowM(previousStrokeM, scale.windowM);
    const pick = (stroke: OutdoorPoint[]) => closestJoint(line, stroke, lineWindow, jointWindowM(pathMetres(stroke), scale.windowM));
    const forwardJoin = pick(forward);
    const backwardJoin = pick(backward);
    const stroke = backwardJoin && (!forwardJoin || backwardJoin.metres + 1 < forwardJoin.metres) ? backward : forward;
    const joint = stroke === backward ? backwardJoin : forwardJoin;
    let next = stroke;
    // Only drop a dangling end when the strokes actually meet there.
    // A closer pair that is still a gap is not a join, so a long overshoot stays.
    if (joint && joint.metres <= scale.meetM) {
      line = cutTail(line, joint.lineIndex);
      next = cutHead(stroke, joint.strokeIndex);
    }
    const gap = metresBetween(line[line.length - 1]!, next[0]!);
    if (gap > scale.joinM) largeGap = true;
    line = [...line, ...next.slice(gap < 1 ? 1 : 0)];
    previousStrokeM = pathMetres(next);
  }
  return { points: line, largeGap, joinM: scale.joinM };
}

function closeNearStart(points: OutdoorPoint[], withinM: number): OutdoorPoint[] {
  if (points.length < 3) return points;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  if (metresBetween(first, last) > withinM) return points;
  if (first.latitude === last.latitude && first.longitude === last.longitude) return points;
  return [...points.slice(0, -1), copyPoint(first)];
}

/**
 * The drawing, kept as the route.
 * Strokes are joined into one line, finger wobble is thinned, and a closed
 * sketch is closed. The line is not sent to the route service.
 */
export function routeFromDrawing(input: {
  strokes: readonly (readonly OutdoorPoint[])[];
  closeLoop?: boolean;
  mode: RouteMode;
  shape?: RouteShape;
  preferPaths?: boolean;
  tier?: Tier | null;
}): DrawnRouteResult {
  const joined = joinDrawnStrokes(input.strokes);
  if (joined.points.length < 2 || pathMetres(joined.points) < 8) {
    return { ok: false, limit: false, error: new Error('short') };
  }
  const close = input.closeLoop === true
    || sketchIsClosed(joined.points)
    || metresBetween(joined.points[0]!, joined.points[joined.points.length - 1]!) <= joined.joinM;
  const simplified = simplifySketch(joined.points, SKETCH_EPSILON_M, DRAWN_ROUTE_POINT_CAP);
  const points = close ? closeNearStart(closeSketchIfLoop(simplified), joined.joinM) : simplified;
  if (points.length < 2 || pathMetres(points) < 8) {
    return { ok: false, limit: false, error: new Error('short') };
  }
  if (routeOverTierLimit(pathMetres(points), input.tier ?? 'standard')) {
    return { ok: false, limit: true };
  }
  const shape: RouteShape = input.shape ?? (close ? 'loop' : 'a_to_b');
  const plan = unmatchedDrawnPlan({
    mode: input.mode,
    shape,
    preferPaths: input.preferPaths === true,
    points,
  });
  const metres = Math.round(pathMetres(points));
  return { ok: true, points, plan, drawnM: metres, routeM: metres, largeGap: joined.largeGap };
}
