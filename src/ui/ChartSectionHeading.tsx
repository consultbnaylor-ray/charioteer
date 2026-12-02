import { View } from 'react-native';

import type { CardSource } from '@/domain/cardSource';
import type { StatIcon } from '@/domain/statIcons';
import { StatGlyph } from '@/ui/statIcons';
import { useAppTheme } from '@/ui/theme';
import { SourcePill } from '@/ui/SourcePill';
import { T } from '@/ui/ui';

/**
 * Shared chart title on Check-in, Nutrition, Health, Workouts, More Garmin Stats, and other chart cards.
 * Larger, bold, high-contrast, and sentence case, so each graph's name is easy to spot.
 * `divider` draws a thin line and extra space above, so a graph that follows other content reads as a new section.
 * `compact` is for two figures side by side, where the full size would wrap.
 */
export function ChartSectionHeading({
  children,
  icon,
  divider = false,
  compact = false,
  source = null,
}: {
  children: string;
  icon?: StatIcon | null;
  divider?: boolean;
  compact?: boolean;
  /** Compact source pill under the title. NOT APPROVED wording lives in cardSource. */
  source?: CardSource | null;
}) {
  const theme = useAppTheme();
  const heading = (
    <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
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
          ...(compact ? { fontSize: 18 * theme.scale, lineHeight: 24 * theme.scale, textAlign: 'center' as const } : null),
        }}
      >
        {children}
      </T>
      {source ? <SourcePill source={source} /> : null}
    </View>
  );
  const row = icon ? (
    <View style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: 28, alignItems: 'center', flexShrink: 0 }}>
        <StatGlyph name={icon} color={theme.colors.ink} label={children} />
      </View>
      {heading}
    </View>
  ) : heading;
  if (!divider) return row;
  return (
    <View
      style={{
        alignSelf: 'stretch',
        marginTop: 8,
        paddingTop: 20,
        marginBottom: 4,
        borderTopWidth: 1,
        borderTopColor: theme.colors.line,
      }}
    >
      {row}
    </View>
  );
}
