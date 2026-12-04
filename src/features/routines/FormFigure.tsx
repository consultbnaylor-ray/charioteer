import Svg, { Circle, Path } from 'react-native-svg';

import { useAppTheme } from '@/ui/theme';

/** A standing figure. It is not a form demo. The licensed loop replaces it. */
export function FormFigure() {
  const theme = useAppTheme();
  const ink = theme.colors.ink;
  return (
    <Svg width={180} height={140} viewBox="0 0 200 160" accessibilityElementsHidden>
      <Circle cx="100" cy="34" r="14" stroke={ink} strokeWidth={3} fill="none" />
      <Path
        d="M100 48 v38 M72 70 h56 M100 86 l-18 40 M100 86 l18 40"
        stroke={ink}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
