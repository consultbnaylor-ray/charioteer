import { THUMOS_GARMIN_NOTE } from '@/domain/garminConnect';
import { GarminAttribution } from '@/ui/GarminAttribution';
import { useAppTheme } from '@/ui/theme';
import { T } from '@/ui/ui';
import { View } from 'react-native';

/** Garmin's sample insights sentence, with the tag, when a reply used Garmin readings. */
export function ThumosGarminNote({ show }: { show: boolean }) {
  const theme = useAppTheme();
  if (!show) return null;
  return (
    <View style={{ gap: 6 }}>
      <GarminAttribution />
      <T
        style={{
          color: theme.colors.ink,
          fontSize: 14 * theme.scale,
          lineHeight: 20 * theme.scale,
        }}
      >
        {THUMOS_GARMIN_NOTE}
      </T>
    </View>
  );
}
