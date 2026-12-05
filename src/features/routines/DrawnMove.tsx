import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { drawnCycle, drawnLift, drawnMoveSvg, type DrawnMoveId } from '@/features/routines/drawnMoves';
import { nextRestStep, REST_LOOP_STEPS } from '@/features/routines/restPose';
import { useReduceMotion } from '@/ui/gridChrome';

const FRAME_MS = 80;

/** Loops a drawn move. Reduced motion holds the key frame. Foreground restarts the step. */
export function DrawnMove({ pose, label }: { pose: DrawnMoveId; label: string }) {
  const reduce = useReduceMotion();
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (reduce) {
      setStep(0);
      return undefined;
    }
    const tick = () => setStep((current) => nextRestStep(current, false));
    const timer = setInterval(tick, FRAME_MS);
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') setStep(0);
    });
    return () => {
      clearInterval(timer);
      app.remove();
    };
  }, [reduce, pose]);

  return (
    <SvgXml
      xml={drawnMoveSvg(pose, drawnLift(step, reduce, REST_LOOP_STEPS), drawnCycle(step, reduce, REST_LOOP_STEPS))}
      width="100%"
      height="100%"
      accessibilityLabel={label}
    />
  );
}
