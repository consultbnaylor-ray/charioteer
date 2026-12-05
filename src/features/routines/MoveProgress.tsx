import { useEffect, useRef } from 'react';
import { ScrollView, Text, View } from 'react-native';

import {
  progressAnnouncement,
  progressFocus,
  progressSegments,
  roundProgress,
  type PlayerState,
  type ProgressSegment,
} from '@/features/routines/player';
import { useAppTheme } from '@/ui/theme';

/** Labels above each move, with one dash per set. Scrolls so the current move and the next one stay in view. */
export function MoveProgress({ state, names }: { state: PlayerState; names: readonly string[] }) {
  const theme = useAppTheme();
  const focus = progressFocus(state, names);
  const segments = progressSegments(state);
  const scroll = useRef<ScrollView>(null);
  const label = progressAnnouncement(state, names);

  useEffect(() => {
    scroll.current?.scrollTo({ x: Math.max(0, focus.groupIndex * 128 - 12), animated: true });
  }, [focus.groupIndex, state.phase, state.index]);

  return (
    <ScrollView
      ref={scroll}
      horizontal
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      showsHorizontalScrollIndicator
      contentContainerStyle={{ flexDirection: 'row', alignItems: 'flex-end', gap: 16, paddingRight: 24 }}
    >
      {focus.groups.map((group, index) => {
        const dashes = segments.slice(group.start, group.start + group.count);
        const done = dashes.length > 0 && dashes.every((dash) => dash === 'done');
        const current = index === focus.groupIndex && state.phase !== 'done';
        const upcoming = !done && !current;
        const color = done ? theme.colors.muted : theme.colors.ink;
        return (
          <View key={`${group.name}-${group.start}`} style={{ width: Math.max(112, group.count * 22) }} onLayout={(event) => {
            if (index === focus.groupIndex) {
              scroll.current?.scrollTo({ x: Math.max(0, event.nativeEvent.layout.x - 12), animated: true });
            }
          }}>
            {current && focus.nextMarker ? (
              <Text style={{ fontFamily: theme.font.bodyStrong, fontSize: 15 * theme.scale, lineHeight: 20 * theme.scale, color: theme.colors.ink }}>
                Next
              </Text>
            ) : (
              <Text style={{ fontSize: 15 * theme.scale, lineHeight: 20 * theme.scale, color: 'transparent' }}> </Text>
            )}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={{
                  flexShrink: 1,
                  fontFamily: current ? theme.font.bodyStrong : theme.font.body,
                  fontSize: 15 * theme.scale,
                  lineHeight: 20 * theme.scale,
                  color,
                }}
              >
                {group.name}
              </Text>
              {done ? (
                <Text style={{ fontFamily: theme.font.body, fontSize: 15 * theme.scale, lineHeight: 20 * theme.scale, color }}>✓</Text>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', gap: 4, marginTop: 6 }}>
              {dashes.map((dash, dashIndex) => (
                <View
                  key={dashIndex}
                  style={{
                    flex: 1,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: dashColor(dash, upcoming, theme.colors.ink, theme.colors.line),
                    opacity: dash === 'now' ? 0.45 : 1,
                  }}
                />
              ))}
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

function dashColor(dash: ProgressSegment, upcoming: boolean, ink: string, line: string): string {
  if (dash === 'ahead' || upcoming) return line;
  return ink;
}

/** HIIT: one dash per round, with the round named above. */
export function RoundProgressRow({ state, rounds }: { state: PlayerState; rounds: readonly number[] }) {
  const theme = useAppTheme();
  const progress = roundProgress(state, rounds);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={progress.label} style={{ gap: 6 }}>
      <Text style={{ fontFamily: theme.font.bodyStrong, fontSize: 15 * theme.scale, lineHeight: 20 * theme.scale, color: theme.colors.ink }}>
        {progress.label}
      </Text>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {progress.segments.map((segment, index) => (
          <View
            key={index}
            style={{
              flex: 1,
              height: 8,
              borderRadius: 4,
              backgroundColor: dashColor(segment, false, theme.colors.ink, theme.colors.line),
              opacity: segment === 'now' ? 0.45 : 1,
            }}
          />
        ))}
      </View>
    </View>
  );
}
