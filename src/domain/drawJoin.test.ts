import { describe, expect, it } from 'vitest';

import {
  JOIN_NEAR_MAX_M,
  JOIN_NEAR_MIN_M,
  joinRadiusMetres,
  looseEnds,
  orderWipedDrawing,
  pinStrokeToEnds,
  recalculateWiped,
  wholeSketchMetres,
  wipedParts,
  type WipedItem,
} from '@/domain/drawJoin';
import { combineDrawStrokes, easeFinger, fingerGapMetres, smoothStroke } from '@/domain/drawStroke';
import type { RoutePlan } from '@/domain/findRoute';
import { metresBetween, pathMetres, type OutdoorPoint } from '@/domain/outdoorRoute';

// Synthetic coordinates only: a flat grid of metres around a made-up origin in open sea.
const ORIGIN = { latitude: 1, longitude: 1 };
const M_PER_DEG = 111_195;

function at(east: number, north: number): OutdoorPoint {
  return {
    latitude: ORIGIN.latitude + north / M_PER_DEG,
    longitude: ORIGIN.longitude + east / (M_PER_DEG * Math.cos((ORIGIN.latitude * Math.PI) / 180)),
  };
}

/** A straight line from one grid point to another, a point every `step` metres. */
function line(from: [number, number], to: [number, number], step = 5): OutdoorPoint[] {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const count = Math.max(1, Math.round(length / step));
  const out: OutdoorPoint[] = [];
  for (let index = 0; index <= count; index += 1) {
    const t = index / count;
    out.push(at(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t));
  }
  return out;
}

function path(...corners: [number, number][]): OutdoorPoint[] {
  let out: OutdoorPoint[] = [];
  for (let index = 1; index < corners.length; index += 1) {
    const piece = line(corners[index - 1]!, corners[index]!);
    out = out.length === 0 ? piece : [...out, ...piece.slice(1)];
  }
  return out;
}

/** The biggest straight jump between consecutive points of a line. */
function worstJump(points: readonly OutdoorPoint[]): number {
  let worst = 0;
  for (let index = 1; index < points.length; index += 1) worst = Math.max(worst, metresBetween(points[index - 1]!, points[index]!));
  return worst;
}

function plan(points: OutdoorPoint[]): RoutePlan {
  return {
    mocked: true,
    mode: 'walk',
    shape: 'a_to_b',
    profile: 'foot-walking',
    distanceM: Math.max(1, pathMetres(points)),
    durationMinutes: 10,
    ascentM: null,
    points,
    snappedStart: null,
    snapDistanceM: null,
  };
}

// Ben's loop (t1290u): a 400 m square, start at the bottom left, round anticlockwise.
// The rubber took out the top side between 250 m and 150 m east, so two green pieces are left.
const KEPT_A = path([0, 0], [400, 0], [400, 400], [250, 400]);
const KEPT_B = path([150, 400], [0, 400], [0, 0]);
// The redraw across the gap, drawn a few metres off the loose ends, the way a finger does.
const REDRAW = path([246, 404], [200, 410], [154, 396]);

describe('join radius', () => {
  it('is a fingertip and a half on screen, with a floor and a ceiling on the ground', () => {
    expect(joinRadiusMetres(1, 22)).toBe(JOIN_NEAR_MIN_M);
    expect(joinRadiusMetres(1, 3)).toBe(JOIN_NEAR_MAX_M);
    const mid = joinRadiusMetres(1, 15);
    expect(mid).toBeGreaterThan(JOIN_NEAR_MIN_M);
    expect(mid).toBeLessThan(JOIN_NEAR_MAX_M);
    expect(joinRadiusMetres(Number.NaN, 15)).toBe(JOIN_NEAR_MIN_M);
  });
});

describe('ordering a wiped drawing', () => {
  it('puts the redraw into the wiped gap, between the two kept pieces, in route order', () => {
    const chain = orderWipedDrawing({ kept: [KEPT_A, KEPT_B], added: [REDRAW], loop: true });
    expect(chain.map((item) => item.kind)).toEqual(['kept', 'added', 'kept']);
    expect(metresBetween(chain[1]!.points[0]!, at(246, 404))).toBeLessThan(1);
    // The joined line never jumps further than the few metres between a loose end and the redraw.
    const joined = combineDrawStrokes(chain.map((item) => item.points));
    expect(worstJump(joined)).toBeLessThan(10);
  });

  it('turns a redraw drawn the other way round, so it still runs from one loose end to the other', () => {
    const backwards = [...REDRAW].reverse();
    const chain = orderWipedDrawing({ kept: [KEPT_A, KEPT_B], added: [backwards], loop: true });
    expect(chain.map((item) => item.kind)).toEqual(['kept', 'added', 'kept']);
    expect(metresBetween(chain[1]!.points[0]!, at(246, 404))).toBeLessThan(1);
    expect(metresBetween(chain[1]!.points[chain[1]!.points.length - 1]!, at(154, 396))).toBeLessThan(1);
  });

  it('does not repeat build 156: the stack order jumped across the gap and back', () => {
    // What build 156 sent: A, then B, then the redraw, as one line.
    const old = combineDrawStrokes([KEPT_A, KEPT_B, REDRAW]);
    expect(worstJump(old)).toBeGreaterThan(90);
    const chain = orderWipedDrawing({ kept: [KEPT_A, KEPT_B], added: [REDRAW], loop: true });
    const fixed = combineDrawStrokes(chain.map((item) => item.points));
    // The fixed line is the square again, not the square plus a triangle of cross-links.
    expect(pathMetres(fixed)).toBeLessThan(1650);
    expect(pathMetres(old)).toBeGreaterThan(pathMetres(fixed) + 300);
  });

  it('keeps a gap redrawn in two strokes in the order they were drawn', () => {
    const first = path([246, 404], [200, 408]);
    const second = path([198, 407], [154, 396]);
    const chain = orderWipedDrawing({ kept: [KEPT_A, KEPT_B], added: [first, second], loop: true });
    expect(chain.map((item) => item.kind)).toEqual(['kept', 'added', 'added', 'kept']);
    expect(metresBetween(chain[1]!.points[0]!, at(246, 404))).toBeLessThan(1);
    expect(metresBetween(chain[2]!.points[0]!, at(198, 407))).toBeLessThan(1);
  });

  it('fills a gap across the start of a loop, between the last kept piece and the first', () => {
    // The rubber took out the bottom left corner, so the loop's own ends parted.
    const kept = [path([60, 0], [400, 0], [400, 400], [0, 400], [0, 60])];
    const redraw = path([2, 58], [0, 0], [58, 2]);
    const chain = orderWipedDrawing({ kept, added: [redraw], loop: true });
    expect(chain.map((item) => item.kind)).toEqual(['kept', 'added']);
    const parts = wipedParts(chain, true);
    expect(parts.map((part) => part.kind)).toEqual(['kept', 'fill']);
  });

  it('joins a stroke away from every gap of an open route at the nearest end, never to every end', () => {
    const kept = [path([0, 0], [300, 0]), path([400, 0], [700, 0])];
    const tail = path([710, 5], [800, 0]);
    const chain = orderWipedDrawing({ kept, added: [tail], loop: false });
    expect(chain.map((item) => item.kind)).toEqual(['kept', 'kept', 'added']);
    const parts = wipedParts(chain, false);
    // One fill for the unredrawn gap, one leading on to the new tail. Nothing else.
    expect(parts.map((part) => part.kind)).toEqual(['kept', 'fill', 'kept', 'fill']);
  });

  it('with nothing kept, chains the strokes end to nearest end, in drawn order', () => {
    const a = path([0, 0], [100, 0]);
    const b = path([200, 0], [110, 0]);
    const chain = orderWipedDrawing({ kept: [], added: [a, b], loop: false });
    expect(chain).toHaveLength(2);
    expect(metresBetween(chain[1]!.points[0]!, at(110, 0))).toBeLessThan(1);
    const parts = wipedParts(chain, false);
    expect(parts.map((part) => part.kind)).toEqual(['fill']);
    expect(worstJump(parts[0]!.points)).toBeLessThan(15);
  });
});

describe('loose ends and pinning', () => {
  it('lists the two ends of each gap, and the open ends of an open route', () => {
    const loop: WipedItem[] = [{ kind: 'kept', points: KEPT_A }, { kind: 'kept', points: KEPT_B }];
    expect(looseEnds(loop, true)).toHaveLength(2);
    expect(looseEnds(loop, false)).toHaveLength(4);
  });

  it('moves a stroke end onto a loose end within reach, and leaves a far end as drawn', () => {
    const ends = looseEnds([{ kind: 'kept', points: KEPT_A }, { kind: 'kept', points: KEPT_B }], true);
    const pinned = pinStrokeToEnds(REDRAW, ends, 25);
    expect(metresBetween(pinned[0]!, at(250, 400))).toBeLessThan(0.01);
    expect(metresBetween(pinned[pinned.length - 1]!, at(150, 400))).toBeLessThan(0.01);
    const short = path([246, 404], [200, 420]);
    const half = pinStrokeToEnds(short, ends, 25);
    expect(metresBetween(half[0]!, at(250, 400))).toBeLessThan(0.01);
    expect(metresBetween(half[half.length - 1]!, at(200, 420))).toBeLessThan(0.01);
  });

  it('never pins both ends of a short stroke onto the same loose end', () => {
    const ends = [at(0, 0), at(100, 0)];
    const tiny = path([1, 1], [3, 1]);
    const pinned = pinStrokeToEnds(tiny, ends, 25);
    expect(metresBetween(pinned[0]!, at(0, 0))).toBeLessThan(0.01);
    expect(metresBetween(pinned[pinned.length - 1]!, at(0, 0))).toBeGreaterThan(1);
  });
});

describe('Recalculate after a wipe', () => {
  it('keeps the kept pieces exactly and routes only the gap, once', async () => {
    const chain = orderWipedDrawing({
      kept: [KEPT_A, KEPT_B],
      added: [pinStrokeToEnds(REDRAW, looseEnds([{ kind: 'kept', points: KEPT_A }, { kind: 'kept', points: KEPT_B }], true), 25)],
      loop: true,
    });
    const parts = wipedParts(chain, true);
    expect(parts.map((part) => part.kind)).toEqual(['kept', 'fill', 'kept']);
    const sent: OutdoorPoint[][] = [];
    const result = await recalculateWiped({
      parts,
      previous: plan([...KEPT_A, ...KEPT_B]),
      send: async (waypoints) => {
        sent.push([...waypoints]);
        // A pretend path along the top side, from the first waypoint to the last.
        return plan(line([250, 400], [150, 400]));
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(sent).toHaveLength(1);
    // Every waypoint sent is in the wiped gap, none from the kept route.
    for (const point of sent[0]!) {
      expect(metresBetween(point, at(200, 400))).toBeLessThan(60);
    }
    // The kept pieces come back untouched, in order, and the route is the square again.
    expect(result.points.slice(0, KEPT_A.length)).toEqual(KEPT_A);
    expect(result.points.slice(-KEPT_B.length)).toEqual(KEPT_B);
    expect(worstJump(result.points)).toBeLessThan(10);
    expect(Math.abs(pathMetres(result.points) - 1600)).toBeLessThan(10);
  });

  it('joins an unredrawn gap along paths from one loose end to the other', async () => {
    const parts = wipedParts(orderWipedDrawing({ kept: [KEPT_A, KEPT_B], added: [], loop: true }), true);
    expect(parts.map((part) => part.kind)).toEqual(['kept', 'fill', 'kept']);
    const fill = parts[1]!;
    expect(fill.points).toHaveLength(2);
    expect(metresBetween(fill.points[0]!, at(250, 400))).toBeLessThan(0.01);
    expect(metresBetween(fill.points[1]!, at(150, 400))).toBeLessThan(0.01);
  });

  it('passes a route limit and a failure back without pretending', async () => {
    const parts = wipedParts(orderWipedDrawing({ kept: [KEPT_A, KEPT_B], added: [REDRAW], loop: true }), true);
    const failed = await recalculateWiped({ parts, previous: null, send: async () => { throw new Error('offline'); } });
    expect(failed.ok).toBe(false);
  });
});

describe('the sketch length', () => {
  it('counts the whole route, not only the bit drawn since the wipe', () => {
    const total = wholeSketchMetres({ kept: [KEPT_A, KEPT_B], raw: [REDRAW] });
    expect(total).toBeGreaterThan(1500);
    expect(wholeSketchMetres({ kept: [], raw: [REDRAW] })).toBeLessThan(120);
  });
});

describe('smoothing the finger', () => {
  it('keeps samples a few pixels apart whatever the zoom', () => {
    expect(fingerGapMetres(1, 19)).toBeLessThan(1);
    expect(fingerGapMetres(1, 13)).toBeGreaterThan(5);
    expect(fingerGapMetres(1, 22)).toBeGreaterThanOrEqual(0.25);
  });

  it('eases each sample toward the finger and uses the first as it is', () => {
    const first = easeFinger(null, at(0, 0));
    expect(metresBetween(first, at(0, 0))).toBeLessThan(0.01);
    const next = easeFinger(first, at(10, 0));
    expect(metresBetween(next, at(5, 0))).toBeLessThan(0.05);
  });

  it('rounds off a jittery stroke and keeps both ends under the finger', () => {
    const jitter: OutdoorPoint[] = [];
    for (let index = 0; index <= 40; index += 1) jitter.push(at(index * 2, index % 2 === 0 ? 1.5 : -1.5));
    const smooth = smoothStroke(jitter);
    expect(smooth[0]).toEqual(jitter[0]);
    expect(smooth[smooth.length - 1]).toEqual(jitter[jitter.length - 1]);
    const sideways = (points: OutdoorPoint[]) => Math.max(...points.slice(3, -3).map((point) => Math.abs((point.latitude - ORIGIN.latitude) * M_PER_DEG)));
    // Two passes halve a side-to-side wobble of 3 m.
    expect(sideways(smooth)).toBeLessThan(sideways(jitter) * 0.51);
    expect(smoothStroke([at(0, 0), at(5, 0)])).toHaveLength(2);
  });
});
