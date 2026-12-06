import { View } from 'react-native';

import type { HealthRangeBar } from '@/domain/healthRangeBar';
import { useChartMotion } from '@/ui/DistanceCharts';
import { goodZoneBand, statsToneColors, targetBandInk } from '@/ui/statsPalette';
import { useAppTheme } from '@/ui/theme';
import { T } from '@/ui/ui';

/**
 * Green healthy range on one row, blue target on the row under it, and one marker
 * through both for the current figure. Two rows keep both bands readable when they
 * overlap. Every colour has a label beside it in the legend.
 */
export function HealthRangeBarView({ bar }: { bar: HealthRangeBar }) {
  const theme = useAppTheme();
  const motion = useChartMotion();
  const colors = statsToneColors(theme.scheme);
  const blue = targetBandInk(theme.scheme);
  const greenFill = goodZoneBand(theme.scheme);
  const span = bar.scaleMax - bar.scaleMin || 1;
  const place = (point: number) => Math.max(0, Math.min(1, (point - bar.scaleMin) / span));
  const band = (low: number, high: number | null, fill: string, edge: string) => {
    const start = place(low);
    const end = high == null ? 1 : place(high);
    return (
      <View
        style={{
          position: 'absolute',
          left: `${start * 100}%`,
          width: `${Math.max(1.5, (end - start) * 100)}%`,
          top: 0,
          bottom: 0,
          backgroundColor: fill,
          borderLeftWidth: 2,
          borderRightWidth: high == null ? 0 : 2,
          borderColor: edge,
        }}
      />
    );
  };
  const rowStyle = { height: 10, borderRadius: 5, overflow: 'hidden' as const, backgroundColor: theme.colors.line };
  const marker = place(bar.value) * motion;
  const small = { fontSize: 13 * theme.scale, lineHeight: 18 * theme.scale };
  return (
    <View accessible accessibilityLabel={bar.spoken} style={{ alignSelf: 'stretch', width: '100%', gap: 6 }}>
      <View accessibilityElementsHidden style={{ paddingVertical: 4 }}>
        <View style={{ gap: 3 }}>
          <View style={rowStyle}>{band(bar.healthy.low, bar.healthy.high, greenFill, colors.good.ink)}</View>
          {bar.target ? <View style={rowStyle}>{band(bar.target.low, bar.target.high, blue.bg, blue.ink)}</View> : null}
        </View>
        <View
          style={{
            position: 'absolute',
            left: `${marker * 100}%`,
            marginLeft: -7,
            top: bar.target ? 7 : 2,
            width: 14,
            height: 14,
            borderRadius: 7,
            backgroundColor: theme.colors.ink,
            borderWidth: 2,
            borderColor: theme.colors.surface,
          }}
        />
      </View>
      <View accessibilityElementsHidden style={{ gap: 2 }}>
        <Legend swatch={theme.colors.ink} edge={theme.colors.ink} round label={bar.youLine} style={small} />
        <Legend swatch={greenFill} edge={colors.good.ink} label={bar.healthyLine} style={small} />
        {bar.targetLine ? <Legend swatch={blue.bg} edge={blue.ink} label={bar.targetLine} style={small} /> : null}
      </View>
      {bar.toGoLine ? <T style={{ fontFamily: theme.font.bodyStrong }}>{bar.toGoLine}</T> : null}
    </View>
  );
}

function Legend({ swatch, edge, label, round = false, style }: { swatch: string; edge: string; label: string; round?: boolean; style: { fontSize: number; lineHeight: number } }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ width: 14, height: 14, borderRadius: round ? 7 : 2, backgroundColor: swatch, borderWidth: 2, borderColor: edge }} />
      <T style={{ flex: 1, ...style }}>{label}</T>
    </View>
  );
}
