/**
 * Small silent MP4 loops, 480×480, keyed by exercise id.
 * Every move is the same figure as the rest clip: peach skin, charcoal shirt,
 * black shorts with the orange stripe, whole body in frame.
 * Metro only bundles a require it can see.
 */
const FORM_LOOPS: Record<string, number> = {
  'arm-circle': require('../../../assets/routines/arm-circle.small.mp4'),
  'bicep-curl': require('../../../assets/routines/bicep-curl.small.mp4'),
  'bird-dog': require('../../../assets/routines/bird-dog.small.mp4'),
  'bulgarian-split-squat': require('../../../assets/routines/bulgarian-split-squat.small.mp4'),
  'burpee': require('../../../assets/routines/burpee.small.mp4'),
  'calf-raise': require('../../../assets/routines/calf-raise.small.mp4'),
  'close-grip-dumbbell-press': require('../../../assets/routines/close-grip-dumbbell-press.small.mp4'),
  'concentration-curl': require('../../../assets/routines/concentration-curl.small.mp4'),
  'dead-bug': require('../../../assets/routines/dead-bug.small.mp4'),
  'diamond-push-up': require('../../../assets/routines/diamond-push-up.small.mp4'),
  'dumbbell-bench-fly': require('../../../assets/routines/dumbbell-bench-fly.small.mp4'),
  'dumbbell-bench-press': require('../../../assets/routines/dumbbell-bench-press.small.mp4'),
  'dumbbell-floor-fly': require('../../../assets/routines/dumbbell-floor-fly.small.mp4'),
  'dumbbell-floor-press': require('../../../assets/routines/dumbbell-floor-press.small.mp4'),
  'dumbbell-overhead-press': require('../../../assets/routines/dumbbell-overhead-press.small.mp4'),
  'dumbbell-push-up': require('../../../assets/routines/dumbbell-push-up.small.mp4'),
  'dumbbell-rdl': require('../../../assets/routines/dumbbell-rdl.small.mp4'),
  'dumbbell-russian-twist': require('../../../assets/routines/dumbbell-russian-twist.small.mp4'),
  'dumbbell-squat': require('../../../assets/routines/dumbbell-squat.small.mp4'),
  'glute-bridge': require('../../../assets/routines/glute-bridge.small.mp4'),
  'hammer-curl': require('../../../assets/routines/hammer-curl.small.mp4'),
  'hanging-leg-raise': require('../../../assets/routines/hanging-leg-raise.small.mp4'),
  'high-knees': require('../../../assets/routines/high-knees.small.mp4'),
  'hollow-hold': require('../../../assets/routines/hollow-hold.small.mp4'),
  'hollow-rock': require('../../../assets/routines/hollow-rock.small.mp4'),
  'incline-push-up': require('../../../assets/routines/incline-push-up.small.mp4'),
  'jump-squat': require('../../../assets/routines/jump-squat.small.mp4'),
  'jumping-jack': require('../../../assets/routines/jumping-jack.small.mp4'),
  'jumping-lunge': require('../../../assets/routines/jumping-lunge.small.mp4'),
  'knee-push-up': require('../../../assets/routines/knee-push-up.small.mp4'),
  'lateral-raise': require('../../../assets/routines/lateral-raise.small.mp4'),
  'long-lever-plank': require('../../../assets/routines/long-lever-plank.small.mp4'),
  'march': require('../../../assets/routines/march.small.mp4'),
  'mcgill-curl-up': require('../../../assets/routines/mcgill-curl-up.small.mp4'),
  'mountain-climber': require('../../../assets/routines/mountain-climber.small.mp4'),
  'overhead-triceps-extension': require('../../../assets/routines/overhead-triceps-extension.small.mp4'),
  'pike-push-up': require('../../../assets/routines/pike-push-up.small.mp4'),
  'plank': require('../../../assets/routines/plank.small.mp4'),
  'plank-shoulder-tap': require('../../../assets/routines/plank-shoulder-tap.small.mp4'),
  'push-up': require('../../../assets/routines/push-up.small.mp4'),
  'rear-delt-fly': require('../../../assets/routines/rear-delt-fly.small.mp4'),
  'reverse-crunch': require('../../../assets/routines/reverse-crunch.small.mp4'),
  'reverse-lunge': require('../../../assets/routines/reverse-lunge.small.mp4'),
  'rower': require('../../../assets/routines/rower.small.mp4'),
  'rower-easy': require('../../../assets/routines/rower-easy.small.mp4'),
  'side-plank': require('../../../assets/routines/side-plank.small.mp4'),
  'side-plank-hip-dip': require('../../../assets/routines/side-plank-hip-dip.small.mp4'),
  'single-leg-calf-raise': require('../../../assets/routines/single-leg-calf-raise.small.mp4'),
  'skater-jump': require('../../../assets/routines/skater-jump.small.mp4'),
  'skull-crusher': require('../../../assets/routines/skull-crusher.small.mp4'),
  'spin-bike': require('../../../assets/routines/spin-bike.small.mp4'),
  'spin-bike-easy': require('../../../assets/routines/spin-bike-easy.small.mp4'),
  'squat': require('../../../assets/routines/squat.small.mp4'),
  'tricep-dip': require('../../../assets/routines/tricep-dip.small.mp4'),
  'wall-sit': require('../../../assets/routines/wall-sit.small.mp4'),
  'weighted-sit-up': require('../../../assets/routines/weighted-sit-up.small.mp4'),
};

export function formLoopSource(animationKey: string): number | null {
  return FORM_LOOPS[animationKey] ?? null;
}

export const FORM_LOOP_IDS: readonly string[] = Object.keys(FORM_LOOPS);

/** Rest between moves: standing, both arms by the sides, gently shaking out. 4 s seamless loop. */
export const REST_LOOP: number = require('../../../assets/routines/rest-shake.small.mp4');

/** Shown beside the rest figure, not baked into the clip. Ben's wording. */
export const REST_LOOP_TEXT = 'Rest for a minute';
