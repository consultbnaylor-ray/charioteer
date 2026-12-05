/**
 * Small silent MP4 loops, 480×480, keyed by exercise id.
 * These are the .small.mp4 encodes. Arm circles and the dumbbell floor fly
 * are left out on purpose: those clips are weak, and drawn figures cover them.
 * Metro only bundles a require it can see.
 */
const FORM_LOOPS: Record<string, number> = {
  'bicep-curl': require('../../../assets/routines/bicep-curl.small.mp4'),
  'bird-dog': require('../../../assets/routines/bird-dog.small.mp4'),
  'dead-bug': require('../../../assets/routines/dead-bug.small.mp4'),
  'diamond-push-up': require('../../../assets/routines/diamond-push-up.small.mp4'),
  'dumbbell-floor-press': require('../../../assets/routines/dumbbell-floor-press.small.mp4'),
  'dumbbell-overhead-press': require('../../../assets/routines/dumbbell-overhead-press.small.mp4'),
  'glute-bridge': require('../../../assets/routines/glute-bridge.small.mp4'),
  'hammer-curl': require('../../../assets/routines/hammer-curl.small.mp4'),
  'hollow-hold': require('../../../assets/routines/hollow-hold.small.mp4'),
  'incline-push-up': require('../../../assets/routines/incline-push-up.small.mp4'),
  'knee-push-up': require('../../../assets/routines/knee-push-up.small.mp4'),
  'lateral-raise': require('../../../assets/routines/lateral-raise.small.mp4'),
  'mcgill-curl-up': require('../../../assets/routines/mcgill-curl-up.small.mp4'),
  'mountain-climber': require('../../../assets/routines/mountain-climber.small.mp4'),
  'overhead-triceps-extension': require('../../../assets/routines/overhead-triceps-extension.small.mp4'),
  'pike-push-up': require('../../../assets/routines/pike-push-up.small.mp4'),
  'plank': require('../../../assets/routines/plank.small.mp4'),
  'plank-shoulder-tap': require('../../../assets/routines/plank-shoulder-tap.small.mp4'),
  'push-up': require('../../../assets/routines/push-up.small.mp4'),
  'rear-delt-fly': require('../../../assets/routines/rear-delt-fly.small.mp4'),
  'reverse-crunch': require('../../../assets/routines/reverse-crunch.small.mp4'),
  'side-plank': require('../../../assets/routines/side-plank.small.mp4'),
  'tricep-dip': require('../../../assets/routines/tricep-dip.small.mp4'),
};

export function formLoopSource(animationKey: string): number | null {
  return FORM_LOOPS[animationKey] ?? null;
}

export const FORM_LOOP_IDS: readonly string[] = Object.keys(FORM_LOOPS);

/** Rest between moves: standing, both arms by the sides, gently shaking out. 4 s seamless loop. */
export const REST_LOOP: number = require('../../../assets/routines/rest-shake.small.mp4');

/** Shown beside the rest figure, not baked into the clip. Ben's wording. */
export const REST_LOOP_TEXT = 'Rest for a minute';
