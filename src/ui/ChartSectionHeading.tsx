import { View } from 'react-native';

import type { StatIcon } from '@/domain/statIcons';
import { StatGlyph } from '@/ui/statIcons';
import { useAppTheme } from '@/ui/theme';
import { T } from '@/ui/ui';

/**
 * Shared chart title on Workouts, More Garmin Stats, and other chart cards.
 * Larger, bold, high-contrast, and sentence case, so each graph's name is easy to spot.
 */
export function ChartSectionHeading({
  children,
  icon,
}: {
  children: string;
  icon?: StatIcon | null;
}) {
  const theme = useAppTheme();
  const heading = (
    <T
      variant="title"
      accessibilityRole="header"
      style={{
        flexShrink: 1,
        fontFamily: theme.font.display,
        fontSize: 22 * theme.scale,
        lineHeight: 28 * theme.scale,
        color: theme.colors.ink,
        letterSpacing: 0,
        textTransform: 'none',
      }}
    >
      {children}
    </T>
  );
  if (!icon) return heading;
  return (
    <View style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: 28, alignItems: 'center', flexShrink: 0 }}>
        <StatGlyph name={icon} color={theme.colors.ink} label={children} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>{heading}</View>
    </View>
  );
}
