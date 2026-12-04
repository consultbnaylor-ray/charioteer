import { Image } from 'expo-image';
import { View } from 'react-native';

import type { CardSource } from '@/domain/cardSource';
import {
  APPLE_HEALTH_SOURCE_LABEL,
  chartAttributionSentence,
  GARMIN_CONNECT_NAME,
  garminAttributionAccessibilityLabel,
  garminAttributionLabel,
} from '@/domain/garminBrand';
import { useAppTheme } from '@/ui/theme';
import { SourcePill } from '@/ui/SourcePill';
import { T } from '@/ui/ui';

/**
 * Official Garmin tag.
 * Garmin Tag-white-high-res.png is the black wordmark on a white plate, for light backgrounds.
 * Garmin Tag-black-high-res.png is the white wordmark on a black plate, for dark backgrounds.
 * The plates are the files Garmin ships. They are not tinted or redrawn.
 */
const TAG_ON_LIGHT = require('../../assets/garmin/garmin-tag-white.png');
const TAG_ON_DARK = require('../../assets/garmin/garmin-tag-black.png');
const CONNECT_TILE = require('../../assets/garmin/garmin-connect-tile.png');

/** About 72–88pt wide, which is the size the brand guide asks for on screen. */
const TAG_WIDTH = 80;
const TAG_HEIGHT = Math.round(TAG_WIDTH * (578 / 1682));

/** Tag logo plus the device model as plain text. No model means the tag alone, read as Garmin. */
export function GarminAttribution({ model }: { model?: string | null }) {
  const theme = useAppTheme();
  const label = garminAttributionLabel(model);
  const modelText = label === 'Garmin' ? '' : label.slice('Garmin'.length).trim();
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={garminAttributionAccessibilityLabel(model)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}
    >
      <Image
        source={theme.scheme === 'dark' ? TAG_ON_DARK : TAG_ON_LIGHT}
        style={{ width: TAG_WIDTH, height: TAG_HEIGHT }}
        contentFit="contain"
        accessible={false}
      />
      {modelText ? (
        <T
          style={{
            flexShrink: 1,
            color: theme.colors.ink,
            fontFamily: theme.font.bodyStrong,
            fontSize: 14 * theme.scale,
            lineHeight: 18 * theme.scale,
          }}
        >
          {modelText}
        </T>
      ) : null}
    </View>
  );
}

/** High-contrast Apple Health label. It is not a badge and not merged into the Garmin tag. */
export function AppleHealthLabel() {
  const theme = useAppTheme();
  return (
    <T
      style={{
        color: theme.colors.ink,
        fontFamily: theme.font.bodyStrong,
        fontSize: 14 * theme.scale,
        lineHeight: 18 * theme.scale,
      }}
    >
      {APPLE_HEALTH_SOURCE_LABEL}
    </T>
  );
}

/**
 * Source under a title.
 * Garmin data uses the tag. A mix adds a separate Apple Health label.
 * Apple-only and manual cards keep the existing pill.
 */
export function CardSourceMark({
  source,
  model = null,
}: {
  source: CardSource;
  model?: string | null;
}) {
  if (source !== 'garmin' && source !== 'both') return <SourcePill source={source} />;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
      <GarminAttribution model={model} />
      {source === 'both' ? <AppleHealthLabel /> : null}
    </View>
  );
}

/** Garmin's chart sentence, in the ink colour, directly under a chart title. */
export function GarminChartSentence({
  source,
}: {
  source: CardSource | null | undefined;
}) {
  const theme = useAppTheme();
  const text = chartAttributionSentence(source);
  if (!text) return null;
  return (
    <T
      style={{
        color: theme.colors.ink,
        fontFamily: theme.font.body,
        fontSize: 14 * theme.scale,
        lineHeight: 20 * theme.scale,
      }}
    >
      {text}
    </T>
  );
}

/** Garmin Connect tile at the 88px minimum, beside the full app name. */
export function GarminConnectMark() {
  const theme = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Image
        source={CONNECT_TILE}
        style={{ width: 88, height: 88 }}
        contentFit="contain"
        accessible={false}
      />
      <T
        variant="label"
        style={{ flexShrink: 1, color: theme.colors.ink }}
      >
        {GARMIN_CONNECT_NAME}
      </T>
    </View>
  );
}

/** Bottom-left credit on a route map. A surface plate keeps the tag on its own black or white. */
export function GarminMapAttribution({ model }: { model?: string | null }) {
  const theme = useAppTheme();
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 8,
        bottom: 8,
        maxWidth: '92%',
        backgroundColor: theme.colors.surface,
        paddingHorizontal: 4,
        paddingVertical: 2,
      }}
    >
      <GarminAttribution model={model} />
    </View>
  );
}
