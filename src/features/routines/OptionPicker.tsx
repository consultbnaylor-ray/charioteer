import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import type { RoutineOption } from '@/features/routines/catalogue';
import { routineOptionKey } from '@/features/routines/copy';
import { radius, useAppTheme } from '@/ui/theme';
import { Card, T } from '@/ui/ui';

/**
 * The option picked for a day, remembered per programme and level.
 * A tap changes the choice at once and saves in the background; if the save fails the choice goes back.
 */
export function useRoutineOption(
  programmeId: string,
  levelId: string,
  options: readonly RoutineOption[] | null,
): { optionId: string | null; choose: (id: string) => void } {
  const [picked, setPicked] = useState<string | null>(null);
  const pickedRef = useRef<string | null>(null);
  pickedRef.current = picked;
  const first = options?.[0]?.id ?? null;

  useEffect(() => {
    if (!options) return undefined;
    let live = true;
    void AsyncStorage.getItem(routineOptionKey(programmeId, levelId)).then((value) => {
      if (live && value && options.some((option) => option.id === value)) setPicked(value);
    }).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [levelId, options, programmeId]);

  const choose = useCallback((id: string) => {
    const before = pickedRef.current;
    if (id === (before ?? first)) return;
    setPicked(id);
    void AsyncStorage.setItem(routineOptionKey(programmeId, levelId), id).catch(() => {
      setPicked((now) => (now === id ? before : now));
    });
  }, [first, levelId, programmeId]);

  const optionId = options ? (options.some((option) => option.id === picked) ? picked : first) : null;
  return { optionId, choose };
}

/** All the options in one box, each a large target. The chosen one has a dot and a heavy outline. */
export function OptionPicker({ title, hint, options, selectedId, onSelect }: {
  title: string;
  hint: string;
  options: readonly RoutineOption[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const theme = useAppTheme();
  return (
    <Card>
      <T variant="title">{title}</T>
      <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
        {options.map((option) => {
          const selected = option.id === selectedId;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="radio"
              accessibilityState={{ selected, checked: selected }}
              accessibilityLabel={`${option.name}. ${option.hint}`}
              onPress={() => onSelect(option.id)}
              style={({ pressed }) => ({
                minHeight: 76,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                paddingHorizontal: 14,
                paddingVertical: 12,
                borderRadius: radius.md,
                borderWidth: selected ? 3 : 1,
                borderColor: selected ? theme.colors.ink : theme.colors.line,
                backgroundColor: selected ? theme.colors.sunken : 'transparent',
                opacity: pressed ? 0.86 : 1,
              })}
            >
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  borderWidth: 2,
                  borderColor: theme.colors.ink,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {selected ? <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: theme.colors.ink }} /> : null}
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="title">{option.name}</T>
                <T variant="muted">{option.hint}</T>
              </View>
            </Pressable>
          );
        })}
      </View>
      <T variant="muted">{hint}</T>
    </Card>
  );
}
