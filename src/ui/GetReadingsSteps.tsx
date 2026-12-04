import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { GET_READINGS_HEADING, OPEN_GARMIN_CONNECT } from '@/domain/garminGetReadings';
import { garminConnectOpenUrl } from '@/domain/healthRefresh';
import { GarminConnectMark } from '@/ui/GarminAttribution';
import { useAppTheme } from '@/ui/theme';
import { T } from '@/ui/ui';

/**
 * Numbered steps under an empty chart, so the card says what to do rather than only "No readings yet".
 * The Garmin Connect link shows only when that app's scheme opens on this phone.
 */
export function GetReadingsSteps({ steps, garmin = false }: { steps: readonly string[]; garmin?: boolean }) {
  const theme = useAppTheme();
  const url = garmin ? garminConnectOpenUrl() : null;
  const [canOpen, setCanOpen] = useState(false);

  useEffect(() => {
    if (!url || steps.length === 0) {
      setCanOpen(false);
      return;
    }
    let live = true;
    void Linking.canOpenURL(url).then((ok) => {
      if (live) setCanOpen(ok === true);
    }).catch(() => {
      if (live) setCanOpen(false);
    });
    return () => {
      live = false;
    };
  }, [url, steps.length]);

  if (steps.length === 0) return null;
  return (
    <View style={{ gap: 4 }} accessibilityLabel={`${GET_READINGS_HEADING}. ${steps.join(' ')}`}>
      <T variant="label">{GET_READINGS_HEADING}</T>
      {steps.map((step, index) => (
        <View key={step} style={{ flexDirection: 'row', gap: 6 }}>
          <T variant="muted" style={{ minWidth: 14 }}>{`${index + 1}.`}</T>
          <T variant="muted" style={{ flex: 1 }}>{step}</T>
        </View>
      ))}
      {url && canOpen ? (
        <>
        <GarminConnectMark />
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={OPEN_GARMIN_CONNECT}
          accessibilityHint="Opens the Garmin Connect app."
          onPress={() => {
            void Linking.openURL(url).catch(() => undefined);
          }}
          style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
        >
          <T style={{ color: theme.colors.ink, textDecorationLine: 'underline' }}>{OPEN_GARMIN_CONNECT}</T>
        </Pressable>
        </>
      ) : null}
    </View>
  );
}
