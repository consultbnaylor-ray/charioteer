import { useEffect, useRef } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { HEALTH_STAT_PERIOD_LABEL, HEALTH_STAT_PERIODS } from '@/domain/healthStatTiles';
import { useStatPeriod } from '@/health/useStatPeriod';
import { rangeChipColors } from '@/ui/statsPalette';
import { useAppTheme } from '@/ui/theme';
import { Choice } from '@/ui/ui';

/** Bright heading above the chips, so the date range is easy to find. */
export const CHANGE_DATA_RANGE_HEADING = 'Change Data Range';

/**
 * Day through 12 months, under a bright green Change Data Range heading.
 * The chips are green. The row scrolls, and the selected period stays in view.
 */
export function StatPeriodToggle({
  periods = HEALTH_STAT_PERIODS,
  selected,
}: {
  periods?: readonly (typeof HEALTH_STAT_PERIODS)[number][];
  /** Highlight this chip when the stored period is not one of `periods`. */
  selected?: (typeof HEALTH_STAT_PERIODS)[number];
} = {}) {
  const theme = useAppTheme();
  const green = rangeChipColors(theme.scheme).edge;
  const [period, setPeriod] = useStatPeriod();
  const shown = selected ?? period;
  const scroller = useRef<ScrollView>(null);
  const offsets = useRef<Partial<Record<string, number>>>({});

  useEffect(() => {
    const x = offsets.current[shown];
    if (x == null) return;
    scroller.current?.scrollTo({ x: Math.max(0, x - 8), animated: false });
  }, [shown]);

  return (
    <View style={{ gap: 8, alignSelf: 'stretch' }}>
      <Text
        accessibilityRole="header"
        style={{ fontFamily: theme.font.display, fontSize: 20 * theme.scale, lineHeight: 26 * theme.scale, color: green, letterSpacing: 0.3 }}
      >
        {CHANGE_DATA_RANGE_HEADING}
      </Text>
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="radiogroup"
        accessibilityLabel="Period"
        contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
      >
        {periods.map((id) => (
          <View
            key={id}
            onLayout={(event) => {
              offsets.current[id] = event.nativeEvent.layout.x;
              if (id === shown) scroller.current?.scrollTo({ x: Math.max(0, event.nativeEvent.layout.x - 8), animated: false });
            }}
          >
            <Choice
              label={HEALTH_STAT_PERIOD_LABEL[id]}
              selected={shown === id}
              onPress={() => setPeriod(id)}
              tone="range"
            />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
