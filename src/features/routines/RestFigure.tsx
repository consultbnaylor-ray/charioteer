import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { nextRestStep, REST_LOOP_STEPS, restLift, restPoseSvg } from '@/features/routines/restPose';
import { useReduceMotion } from '@/ui/gridChrome';

const FRAME_MS = 80;

/** Slow overhead stretch. Reduced motion stays on the standing frame. The loop restarts if the app returns. */
export function RestFigure() {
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
      if (state === 'active') tick();
    });
    return () => {
      clearInterval(timer);
      app.remove();
    };
  }, [reduce]);

  return (
    <SvgXml
      xml={restPoseSvg(restLift(step, reduce, REST_LOOP_STEPS))}
      width="100%"
      height="100%"
      accessibilityElementsHidden
    />
  );
}
