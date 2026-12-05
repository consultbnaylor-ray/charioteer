/**
 * Moves with no clip in the same pack as the MP4s.
 * Drawn in the flat colours of those clips: peach skin, charcoal shirt,
 * black shorts, orange stripe and sole. Reduced motion holds the key frame.
 */

import { REST_COLOURS, REST_LOOP_STEPS } from './restPose';

export const DRAWN_MOVES = ['squat', 'dumbbell-squat', 'reverse-lunge', 'calf-raise', 'wall-sit', 'high-knees'] as const;

export type DrawnMoveId = (typeof DRAWN_MOVES)[number];

type Pt = { x: number; y: number };

export function isDrawnMove(id: string): id is DrawnMoveId {
  return (DRAWN_MOVES as readonly string[]).includes(id);
}

/** 0 is the easy end of the move. 1 is the key frame. Reduced motion stays on the key frame. */
export function drawnLift(step: number, reduceMotion: boolean, steps = REST_LOOP_STEPS): number {
  if (reduceMotion || steps <= 0) return 1;
  const turn = ((step % steps) + steps) % steps;
  return Math.sin((turn / steps) * Math.PI);
}

function clamp(lift: number): number {
  return Math.min(1, Math.max(0, lift));
}

function n(value: number): string {
  return value.toFixed(1);
}

function line(a: Pt, b: Pt, color: string, width: number): string {
  return `<path d="M${n(a.x)} ${n(a.y)} L${n(b.x)} ${n(b.y)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
}

function polar(origin: Pt, length: number, angleFromUp: number, forward: number): Pt {
  return {
    x: origin.x + Math.sin(angleFromUp) * length * forward,
    y: origin.y - Math.cos(angleFromUp) * length,
  };
}

/** Side view, facing left. Forward is negative x. */
export function squatJoints(lift: number): {
  heel: Pt;
  toe: Pt;
  knee: Pt;
  hip: Pt;
  shoulder: Pt;
  head: Pt;
  hand: Pt;
} {
  const t = clamp(lift);
  const heel = { x: 286, y: 404 };
  const toe = { x: 196, y: 412 };
  const shin = 0.08 + t * 0.42;
  const knee = {
    x: heel.x - Math.sin(shin) * 108,
    y: heel.y - Math.cos(shin) * 108,
  };
  const thigh = 0.12 + t * 1.28;
  const hip = {
    x: knee.x + Math.sin(thigh) * 108,
    y: knee.y - Math.cos(thigh) * 108,
  };
  const lean = 0.06 + t * 0.38;
  const shoulder = polar(hip, 112, lean, -1);
  const head = polar(shoulder, 40, lean, -1);
  const hand = {
    x: shoulder.x - 24 - t * 48,
    y: shoulder.y + 54 - t * 16,
  };
  return { heel, toe, knee, hip, shoulder, head, hand };
}

/** Same squat, with the hands hanging at the sides so the dumbbells stay beside the thighs. */
export function dumbbellSquatJoints(lift: number): ReturnType<typeof squatJoints> {
  const joints = squatJoints(lift);
  return {
    ...joints,
    hand: { x: joints.shoulder.x + 26, y: joints.hip.y + 8 },
  };
}

function person(parts: {
  back?: Pt[];
  front: Pt[];
  torso: [Pt, Pt];
  head: Pt;
  hairBack: boolean;
  arms: Array<[Pt, Pt]>;
  wall?: [Pt, Pt];
}): string {
  const { skin, skinShade, shirt, shorts, stripe, hair, shoe } = REST_COLOURS;
  const chunks: string[] = [];
  if (parts.wall) chunks.push(line(parts.wall[0], parts.wall[1], '#2A2A2A', 16));
  const strokeLeg = (points: Pt[], color: string, width: number) => {
    for (let index = 0; index < points.length - 1; index += 1) {
      const from = points[index];
      const to = points[index + 1];
      if (from && to) chunks.push(line(from, to, color, width));
    }
  };
  if (parts.back) strokeLeg(parts.back, skinShade, 20);
  strokeLeg(parts.front, skin, 24);
  const [hip, shoulder] = parts.torso;
  chunks.push(line(hip, shoulder, shirt, 36));
  const thighMid = parts.front[1];
  if (thighMid) {
    chunks.push(line(hip, {
      x: hip.x + (thighMid.x - hip.x) * 0.45,
      y: hip.y + (thighMid.y - hip.y) * 0.45,
    }, shorts, 30));
    chunks.push(line(hip, {
      x: hip.x + (thighMid.x - hip.x) * 0.42 + 8,
      y: hip.y + (thighMid.y - hip.y) * 0.42,
    }, stripe, 5));
  }
  chunks.push(`<circle cx="${n(parts.head.x)}" cy="${n(parts.head.y)}" r="32" fill="${skin}"/>`);
  const hairShift = parts.hairBack ? 16 : -10;
  chunks.push(`<path d="M${n(parts.head.x + hairShift)} ${n(parts.head.y - 8)} c-8 -28 28 -36 40 -18 c6 10 -8 16 -20 12 c-14 -8 -22 4 -18 10 c-12 -2 -14 -12 -2 -4 z" fill="${hair}"/>`);
  for (const [from, to] of parts.arms) chunks.push(line(from, to, skin, 18));
  const foot = parts.front[parts.front.length - 1];
  const toes = parts.front.length > 2 ? parts.front[parts.front.length - 2] : undefined;
  if (foot && parts.front[0]) {
    const heel = parts.front[parts.front.length - 1];
    if (heel && toes === undefined) {
      chunks.push(line({ x: heel.x + 8, y: heel.y + 6 }, { x: heel.x - 36, y: heel.y + 10 }, shoe, 12));
      chunks.push(line({ x: heel.x + 6, y: heel.y + 12 }, { x: heel.x - 34, y: heel.y + 16 }, stripe, 4));
    }
  }
  return chunks.join('');
}

function shoe(heel: Pt, toe: Pt): string {
  const { shoe, stripe } = REST_COLOURS;
  return line(heel, toe, shoe, 14) + line({ x: heel.x, y: heel.y + 8 }, { x: toe.x, y: toe.y + 6 }, stripe, 5);
}

function frame(body: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480">
  <rect width="480" height="480" fill="#000000"/>
  ${body}
</svg>`;
}

function dumbbell(at: Pt): string {
  return [
    line({ x: at.x - 16, y: at.y }, { x: at.x + 16, y: at.y }, '#181818', 6),
    `<circle cx="${n(at.x - 16)}" cy="${n(at.y)}" r="8" fill="${REST_COLOURS.stripe}"/>`,
    `<circle cx="${n(at.x + 16)}" cy="${n(at.y)}" r="8" fill="${REST_COLOURS.stripe}"/>`,
  ].join('');
}

export function squatSvg(lift: number, withDumbbells = false): string {
  const { heel, toe, knee, hip, shoulder, head, hand } = withDumbbells ? dumbbellSquatJoints(lift) : squatJoints(lift);
  const backKnee = { x: knee.x + 14, y: knee.y + 6 };
  const backHip = { x: hip.x + 10, y: hip.y + 4 };
  const backHeel = { x: heel.x + 16, y: heel.y };
  const backToe = { x: toe.x + 12, y: toe.y };
  return frame([
    shoe(backHeel, backToe),
    line(backHeel, backKnee, REST_COLOURS.skinShade, 20),
    line(backKnee, backHip, REST_COLOURS.skinShade, 20),
    shoe(heel, toe),
    line(heel, knee, REST_COLOURS.skin, 24),
    line(knee, hip, REST_COLOURS.skin, 24),
    line(hip, shoulder, REST_COLOURS.shirt, 36),
    line(hip, { x: hip.x + (knee.x - hip.x) * 0.4, y: hip.y + (knee.y - hip.y) * 0.4 }, REST_COLOURS.shorts, 28),
    line(hip, { x: hip.x + (knee.x - hip.x) * 0.36 + 7, y: hip.y + (knee.y - hip.y) * 0.36 }, REST_COLOURS.stripe, 5),
    `<circle cx="${n(head.x)}" cy="${n(head.y)}" r="32" fill="${REST_COLOURS.skin}"/>`,
    `<path d="M${n(head.x + 8)} ${n(head.y - 6)} c-6 -30 30 -34 38 -12 c4 12 -12 14 -22 8 c-10 -10 -16 6 -12 12 c-10 -4 -12 -14 0 -8 z" fill="${REST_COLOURS.hair}"/>`,
    line(shoulder, hand, REST_COLOURS.skin, 18),
    withDumbbells ? dumbbell(hand) : '',
  ].join(''));
}

export function reverseLungeSvg(lift: number): string {
  const t = clamp(lift);
  const frontHeel = { x: 250, y: 404 };
  const frontToe = { x: 176, y: 412 };
  const frontKnee = {
    x: frontHeel.x - (6 + t * 18),
    y: frontHeel.y - (108 - t * 28),
  };
  const hip = {
    x: frontKnee.x + (12 + t * 8),
    y: frontKnee.y - (100 - t * 36),
  };
  const shoulder = { x: hip.x - t * 10, y: hip.y - 112 };
  const head = { x: shoulder.x - 4, y: shoulder.y - 40 };
  const hand = { x: shoulder.x - 20 - t * 16, y: shoulder.y + 36 - t * 10 };
  const backToe = { x: 300 + t * 70, y: 412 };
  const backHeel = { x: backToe.x + 48, y: 406 - t * 10 };
  const backKnee = {
    x: (backHeel.x + hip.x) / 2 - t * 6,
    y: 404 - (70 - t * 48),
  };
  return frame([
    shoe(backHeel, backToe),
    line(backHeel, backKnee, REST_COLOURS.skinShade, 20),
    line(backKnee, hip, REST_COLOURS.skinShade, 20),
    shoe(frontHeel, frontToe),
    line(frontHeel, frontKnee, REST_COLOURS.skin, 24),
    line(frontKnee, hip, REST_COLOURS.skin, 24),
    line(hip, shoulder, REST_COLOURS.shirt, 34),
    line(hip, { x: hip.x + (frontKnee.x - hip.x) * 0.35, y: hip.y + (frontKnee.y - hip.y) * 0.4 }, REST_COLOURS.shorts, 26),
    line(hip, { x: hip.x + 6, y: hip.y + 28 }, REST_COLOURS.stripe, 5),
    `<circle cx="${n(head.x)}" cy="${n(head.y)}" r="32" fill="${REST_COLOURS.skin}"/>`,
    `<path d="M${n(head.x + 10)} ${n(head.y - 4)} c-4 -28 28 -32 36 -10 c4 10 -10 12 -20 8 z" fill="${REST_COLOURS.hair}"/>`,
    line(shoulder, hand, REST_COLOURS.skin, 18),
  ].join(''));
}

export function calfRaiseSvg(lift: number): string {
  const t = clamp(lift);
  const toe = { x: 210, y: 412 };
  const heel = { x: 268, y: 406 - t * 36 };
  const ankle = { x: 250, y: 392 - t * 34 };
  const knee = { x: ankle.x + 2, y: ankle.y - 108 };
  const hip = { x: knee.x, y: knee.y - 104 };
  const shoulder = { x: hip.x - 4, y: hip.y - 112 };
  const head = { x: shoulder.x - 2, y: shoulder.y - 40 };
  const hand = { x: shoulder.x + 8, y: shoulder.y + 70 };
  return frame([
    shoe(heel, toe),
    line(ankle, knee, REST_COLOURS.skin, 24),
    line(knee, hip, REST_COLOURS.skin, 24),
    line(hip, shoulder, REST_COLOURS.shirt, 34),
    line(hip, { x: hip.x, y: hip.y + 36 }, REST_COLOURS.shorts, 28),
    line(hip, { x: hip.x + 10, y: hip.y + 34 }, REST_COLOURS.stripe, 5),
    `<circle cx="${n(head.x)}" cy="${n(head.y)}" r="32" fill="${REST_COLOURS.skin}"/>`,
    `<path d="M${n(head.x + 12)} ${n(head.y - 6)} c-4 -28 26 -30 34 -8 z" fill="${REST_COLOURS.hair}"/>`,
    line(shoulder, hand, REST_COLOURS.skin, 18),
  ].join(''));
}

export function wallSitSvg(lift: number): string {
  const t = clamp(lift);
  const wallX = 360;
  const hipY = 250 + (1 - t) * 90;
  const hip = { x: wallX - 18, y: hipY };
  const knee = { x: hip.x - 100, y: hip.y + (1 - t) * 20 };
  const heel = { x: knee.x + t * 6, y: 408 };
  const toe = { x: heel.x - 62, y: 414 };
  const shoulder = { x: wallX - 16, y: hip.y - 112 };
  const head = { x: shoulder.x - 2, y: shoulder.y - 40 };
  const hand = { x: shoulder.x - 24, y: shoulder.y + 48 };
  return frame([
    line({ x: wallX, y: 70 }, { x: wallX, y: 430 }, '#2A2A2A', 18),
    shoe(heel, toe),
    line(heel, knee, REST_COLOURS.skin, 24),
    line(knee, hip, REST_COLOURS.skin, 24),
    line(hip, shoulder, REST_COLOURS.shirt, 34),
    line(hip, { x: hip.x - 40, y: hip.y + 8 }, REST_COLOURS.shorts, 28),
    line(hip, { x: hip.x - 36, y: hip.y + 16 }, REST_COLOURS.stripe, 5),
    `<circle cx="${n(head.x)}" cy="${n(head.y)}" r="32" fill="${REST_COLOURS.skin}"/>`,
    `<path d="M${n(head.x + 14)} ${n(head.y - 4)} c-2 -26 24 -28 32 -8 z" fill="${REST_COLOURS.hair}"/>`,
    line(shoulder, hand, REST_COLOURS.skin, 18),
  ].join(''));
}

export function highKneesSvg(lift: number): string {
  const t = clamp(lift);
  const drive = Math.sin(t * Math.PI);
  const stanceHeel = { x: 270, y: 408 };
  const stanceToe = { x: 198, y: 414 };
  const stanceKnee = { x: 262, y: 300 };
  const hip = { x: 258, y: 196 };
  const shoulder = { x: 250, y: 86 };
  const head = { x: 246, y: 46 };
  const highKnee = { x: 214, y: 196 + (1 - drive) * 70 };
  const highFoot = { x: 196, y: highKnee.y + 36 };
  const handFront = { x: 180, y: 120 - drive * 24 };
  const handBack = { x: 300, y: 150 + drive * 16 };
  return frame([
    shoe(stanceHeel, stanceToe),
    line(stanceHeel, stanceKnee, REST_COLOURS.skin, 24),
    line(stanceKnee, hip, REST_COLOURS.skin, 24),
    line(highFoot, highKnee, REST_COLOURS.skinShade, 20),
    line(highKnee, hip, REST_COLOURS.skinShade, 20),
    line(hip, shoulder, REST_COLOURS.shirt, 34),
    line(hip, { x: hip.x, y: hip.y + 34 }, REST_COLOURS.shorts, 28),
    line(hip, { x: hip.x + 10, y: hip.y + 30 }, REST_COLOURS.stripe, 5),
    `<circle cx="${n(head.x)}" cy="${n(head.y)}" r="32" fill="${REST_COLOURS.skin}"/>`,
    `<path d="M${n(head.x + 12)} ${n(head.y - 8)} c-4 -26 24 -28 32 -6 z" fill="${REST_COLOURS.hair}"/>`,
    line(shoulder, handFront, REST_COLOURS.skin, 16),
    line(shoulder, handBack, REST_COLOURS.skinShade, 16),
  ].join(''));
}

export function drawnMoveSvg(id: DrawnMoveId, lift: number): string {
  if (id === 'squat') return squatSvg(lift);
  if (id === 'dumbbell-squat') return squatSvg(lift, true);
  if (id === 'reverse-lunge') return reverseLungeSvg(lift);
  if (id === 'calf-raise') return calfRaiseSvg(lift);
  if (id === 'wall-sit') return wallSitSvg(lift);
  return highKneesSvg(lift);
}
