import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { APP_FULL_NAME } from '@/domain/appName';
import { topSafeInset } from '@/ui/safeArea';
import { useAppTheme } from '@/ui/theme';
import { Mark, T, Wordmark } from '@/ui/ui';

/** Full-screen hold while the account is opening. The spinner stays in motion. */
export function OpeningDay({ background }: { background: string }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{ flex: 1, backgroundColor: background, alignItems: 'center', justifyContent: 'center', gap: 14, paddingTop: topSafeInset(insets.top) }}
      accessibilityRole="progressbar"
      accessibilityLabel="Opening your day"
    >
      <Mark size={120} />
      <Wordmark size={28} />
      <T variant="muted">{APP_FULL_NAME}</T>
      <ActivityIndicator color={theme.colors.ink} />
      <T variant="muted">Opening your day…</T>
    </View>
  );
}
