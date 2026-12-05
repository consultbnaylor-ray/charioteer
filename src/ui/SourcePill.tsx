import { View } from 'react-native';

import { sourceLabel, type CardSource } from '@/domain/cardSource';
import { useAppTheme } from '@/ui/theme';
import { T } from '@/ui/ui';

/** Compact source pill for a card heading. Quiet, so it does not compete with a rating chip. */
export function SourcePill({ source }: { source: CardSource }) {
  const theme = useAppTheme();
  const label = sourceLabel(source);
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={`Source, ${label}`}
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.surface,
      }}
    >
      <T
        variant="muted"
        style={{
          fontFamily: theme.font.bodyStrong,
          fontSize: 12 * theme.scale,
          lineHeight: 16 * theme.scale,
        }}
      >
        {label}
      </T>
    </View>
  );
}
