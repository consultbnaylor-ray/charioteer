/**
 * Standing rest pose in the same flat colours as the move clips:
 * peach skin, charcoal shirt, black shorts, orange stripe and sole.
 * The rest screen now plays assets/routines/rest-shake.small.mp4. These colours
 * and the frame helpers are still used by the drawn moves.
 */

export const REST_LOOP_STEPS = 96;

export const REST_COLOURS = {
  skin: '#E09860',
  skinShade: '#C08048',
  shirt: '#303030',
  shorts: '#181818',
  stripe: '#E06010',
  hair: '#201810',
  shoe: '#141414',
} as const;

/** 0 is a still stand. 1 is the top of a slow overhead stretch. Reduced motion stays at 0. */
export function restLift(step: number, reduceMotion: boolean, steps = REST_LOOP_STEPS): number {
  if (reduceMotion || steps <= 0) return 0;
  const turn = ((step % steps) + steps) % steps;
  return Math.sin((turn / steps) * Math.PI);
}

export function nextRestStep(step: number, reduceMotion: boolean, steps = REST_LOOP_STEPS): number {
  if (reduceMotion) return 0;
  return (step + 1) % steps;
}

export function restPoseAngles(lift: number): { arm: number; lean: number } {
  const t = Math.min(1, Math.max(0, lift));
  return {
    arm: 16 - t * 166,
    lean: -t * 6,
  };
}

/** One frame of the rest figure. `lift` 0 is standing. `lift` 1 has the arms overhead. */
export function restPoseSvg(lift: number): string {
  const { arm, lean } = restPoseAngles(lift);
  const { skin, skinShade, shirt, shorts, stripe, hair, shoe } = REST_COLOURS;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480">
  <rect width="480" height="480" fill="#000000"/>
  <ellipse cx="250" cy="432" rx="70" ry="8" fill="#101010"/>
  <g transform="translate(246 268)">
    <path d="M-8 10 C-10 70 -6 112 0 142" fill="none" stroke="${skin}" stroke-width="24" stroke-linecap="round"/>
    <path d="M6 16 C10 74 16 116 22 140" fill="none" stroke="${skinShade}" stroke-width="20" stroke-linecap="round"/>
    <path d="M-8 142 C-4 156 8 160 22 156" fill="none" stroke="${shoe}" stroke-width="14" stroke-linecap="round"/>
    <path d="M14 142 C20 156 32 160 42 154" fill="none" stroke="${shoe}" stroke-width="14" stroke-linecap="round"/>
    <path d="M-6 158 C8 164 24 164 30 158" fill="none" stroke="${stripe}" stroke-width="4" stroke-linecap="round"/>
    <path d="M16 158 C26 164 40 164 48 156" fill="none" stroke="${stripe}" stroke-width="4" stroke-linecap="round"/>
    <g transform="rotate(${lean.toFixed(2)})">
      <path d="M-18 -8 C-22 -78 -16 -132 -4 -148 L22 -140 C28 -88 24 -20 16 4 Z" fill="${shirt}"/>
      <path d="M-16 0 H28 C32 28 24 58 8 62 H-8 C-18 48 -20 22 -16 0 Z" fill="${shorts}"/>
      <path d="M8 6 V54" stroke="${stripe}" stroke-width="5" stroke-linecap="round"/>
      <circle cx="-6" cy="-186" r="34" fill="${skin}"/>
      <path d="M-36 -196 C-40 -230 -8 -236 10 -228 C22 -222 8 -200 -2 -196 C-28 -214 -34 -176 -28 -168 C-40 -176 -34 -190 -36 -196 Z" fill="${hair}"/>
      <circle cx="-28" cy="-184" r="5" fill="${skinShade}"/>
      <path d="M-40 -180 C-48 -178 -46 -170 -38 -172" fill="none" stroke="${skinShade}" stroke-width="3" stroke-linecap="round"/>
      <g transform="translate(18 -136) rotate(${arm.toFixed(2)})">
        <path d="M0 0 C14 8 16 70 4 96" fill="none" stroke="${skin}" stroke-width="20" stroke-linecap="round"/>
        <circle cx="6" cy="104" r="11" fill="${skin}"/>
      </g>
    </g>
  </g>
</svg>`;
}
