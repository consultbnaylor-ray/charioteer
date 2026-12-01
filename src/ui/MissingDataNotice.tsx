import { useState } from 'react';
import { View } from 'react-native';

import { REFRESH_NOW, WHAT_TO_CHECK, type MissingNotice } from '@/domain/missingData';
import { ExpandableRow } from '@/ui/ExpandableRow';
import { Button, T } from '@/ui/ui';

export type MissingAction = {
  label: string;
  onPress: () => void;
  pending?: boolean;
};

/**
 * One short sentence, the buttons that do something, then a collapsed "Data missing? What to check".
 * The numbered steps sit below the controls and stay closed until opened.
 * It has no card of its own, so it can sit in a full-width card or inside another.
 */
export function MissingDataNotice({
  notice,
  action,
  onRefresh,
  refreshing = false,
}: {
  notice: MissingNotice;
  /** The one thing that fixes it in the app, such as Connect Apple Health. */
  action?: MissingAction;
  /** Shown as Refresh now when the notice asks for it. */
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  return (
    <View style={{ alignSelf: 'stretch', gap: 8 }}>
      <T>{notice.sentence}</T>
      {action ? <Button label={action.label} pending={action.pending} onPress={action.onPress} /> : null}
      {notice.refresh && onRefresh ? (
        <Button label={REFRESH_NOW} tone="quiet" pending={refreshing} pendingLabel="Refreshing" onPress={onRefresh} />
      ) : null}
      <MissingDataSteps steps={notice.steps} about={notice.sentence} />
    </View>
  );
}

/** The collapsed "Data missing? What to check" row. Closed until opened. */
export function MissingDataSteps({ steps, about }: { steps: readonly string[]; about?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ alignSelf: 'stretch', gap: 8 }}>
      <ExpandableRow
        label={WHAT_TO_CHECK}
        accessibilityLabel={about ? `${WHAT_TO_CHECK}: ${about}` : WHAT_TO_CHECK}
        expanded={open}
        onPress={() => setOpen((value) => !value)}
        hint={open ? 'Hide' : 'Show'}
      />
      {open ? (
        <View style={{ gap: 6 }}>
          {steps.map((step, index) => (
            <T key={`${index}-${step}`}>{`${index + 1}. ${step}`}</T>
          ))}
        </View>
      ) : null}
    </View>
  );
}
