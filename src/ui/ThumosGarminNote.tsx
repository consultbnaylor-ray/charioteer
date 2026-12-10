import { THUMOS_GARMIN_NOTE } from '@/domain/garminConnect';
import { GarminAttribution } from '@/ui/GarminAttribution';
import { useAppTheme } from '@/ui/theme';
import { T } from '@/ui/ui';
import { View } from 'react-native';

/**
 * The Garmin tag and the Thumos attribution line, drawn inside the reply bubble it belongs to,
 * below a thin divider, so it reads as part of that one reply and not as a footer for the chat.
 * Shown only when that reply had Garmin readings in its prompt.
 */
export function ThumosGarminNote({ show }: { show: boolean }) {
  const theme = useAppTheme();
  if (!show) return null;
  return (
    <View
      style={{
        gap: 6,
        marginTop: 10,
        paddingTop: 10,
        borderTopWidth: 1,
        borderTopColor: theme.colors.line,
      }}
    >
      <GarminAttribution />
      <T
        style={{
          color: theme.colors.ink,
          fontSize: 13 * theme.scale,
          lineHeight: 18 * theme.scale,
        }}
      >
        {THUMOS_GARMIN_NOTE}
      </T>
    </View>
  );
}
