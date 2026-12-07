import { useEffect, useRef } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { clockText } from '@/features/routines/catalogue';
import { hardLeftLine } from '@/features/routines/copy';
import {
  blockProgress,
  progressAnnouncement,
  progressFocus,
  progressSegments,
  roundProgress,
  type PlayerState,
  type ProgressSegment,
} from '@/features/routines/player';
import { useAppTheme } from '@/ui/theme';

/** Labels above each move, with one dash per set. Sets go in rounds, so the row scrolls to whichever move is on screen. */
export function MoveProgress({ state, names }: { state: PlayerState; names: readonly string[] }) {
  const theme = useAppTheme();
  const focus = progressFocus(state, names);
  const segments = progressSegments(state);
  const scroll = useRef<ScrollView>(null);
  /** Where each move sits in the row, so the row can scroll to the move on screen as the rounds hop between moves. */
  const placed = useRef<number[]>([]);
  const label = progressAnnouncement(state, names);

  useEffect(() => {
    const x = placed.current[focus.groupIndex] ?? focus.groupIndex * 128;
    scroll.current?.scrollTo({ x: Math.max(0, x - 12), animated: true });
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
        const dashes = group.steps.map((step) => segments[step] ?? 'ahead');
        const done = dashes.length > 0 && dashes.every((dash) => dash === 'done');
        const current = index === focus.groupIndex && state.phase !== 'done';
        const upcoming = !done && !current;
        const color = done ? theme.colors.muted : theme.colors.ink;
        return (
          <View key={`${group.name}-${group.start}`} style={{ width: Math.max(112, group.count * 22) }} onLayout={(event) => {
            placed.current[index] = event.nativeEvent.layout.x;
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

/**
 * HIIT: one dash per round, with the round named above.
 * A round of short blocks (no-kit 4×4) also shows the block, a dash per block, and the time left in the hard interval.
 */
export function RoundProgressRow({ state, rounds, seconds }: { state: PlayerState; rounds: readonly number[]; seconds: readonly (number | null)[] }) {
  const theme = useAppTheme();
  const progress = roundProgress(state, rounds);
  const blocks = blockProgress(state, rounds, seconds);
  const label = blocks ? `${progress.label} · ${blocks.label}` : progress.label;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={blocks ? `${label}. ${hardLeftLine(clockText(blocks.hardLeft))}` : label} style={{ gap: 6 }}>
      <Text style={{ fontFamily: theme.font.bodyStrong, fontSize: 15 * theme.scale, lineHeight: 20 * theme.scale, color: theme.colors.ink }}>
        {label}
      </Text>
      <Dashes segments={progress.segments} height={8} ink={theme.colors.ink} line={theme.colors.line} />
      {blocks ? (
        <>
          <Dashes segments={blocks.segments} height={6} ink={theme.colors.ink} line={theme.colors.line} />
          <Text style={{ fontFamily: theme.font.body, fontSize: 15 * theme.scale, lineHeight: 20 * theme.scale, color: theme.colors.muted }}>
            {hardLeftLine(clockText(blocks.hardLeft))}
          </Text>
        </>
      ) : null}
    </View>
  );
}

function Dashes({ segments, height, ink, line }: { segments: readonly ProgressSegment[]; height: number; ink: string; line: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {segments.map((segment, index) => (
        <View
          key={index}
          style={{
            flex: 1,
            height,
            borderRadius: height / 2,
            backgroundColor: dashColor(segment, false, ink, line),
            opacity: segment === 'now' ? 0.45 : 1,
          }}
        />
      ))}
    </View>
  );
}
