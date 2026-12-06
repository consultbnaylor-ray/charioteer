import { Text, View } from 'react-native';

import { stepLabel } from '@/features/routines/stepList';
import { useAppTheme } from '@/ui/theme';

export type StepRow = {
  name: string;
  dose: string;
  note?: string | null;
};

/** A numbered list of moves. Rows are not buttons. */
export function StepList({ rows }: { rows: readonly StepRow[] }) {
  const theme = useAppTheme();
  const total = rows.length;
  return (
    <View accessibilityRole="list">
      {rows.map((row, index) => (
        <View
          key={`${row.name}-${index}`}
          accessible
          accessibilityLabel={stepLabel(index, total, row.name, row.dose)}
          style={{
            flexDirection: 'row',
            alignItems: 'baseline',
            gap: 12,
            paddingVertical: 12,
            borderBottomWidth: index < total - 1 ? 1 : 0,
            borderBottomColor: theme.colors.line,
          }}
        >
          <Text style={{ width: 36, fontFamily: theme.font.body, fontSize: 17 * theme.scale, lineHeight: 24 * theme.scale, color: theme.colors.muted }}>
            {index + 1}.
          </Text>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontFamily: theme.font.body, fontSize: 17 * theme.scale, lineHeight: 24 * theme.scale, color: theme.colors.ink }}>
              {row.name}
            </Text>
            {row.note ? (
              <Text style={{ fontFamily: theme.font.body, fontSize: 15 * theme.scale, lineHeight: 22 * theme.scale, color: theme.colors.muted }}>
                {row.note}
              </Text>
            ) : null}
          </View>
          <Text style={{ fontFamily: theme.font.body, fontSize: 15 * theme.scale, lineHeight: 22 * theme.scale, color: theme.colors.muted }}>
            {row.dose}
          </Text>
        </View>
      ))}
    </View>
  );
}
