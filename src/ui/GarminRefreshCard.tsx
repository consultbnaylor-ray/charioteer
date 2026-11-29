import { useCallback, useEffect, useRef } from 'react';
import { View } from 'react-native';

import { formatUkTime } from '@/domain/dates';
import { REFRESH_GARMIN, REFRESH_GARMIN_PENDING, refreshedAtLine } from '@/domain/recordedRoutes';
import { currentGarminActivityIds } from '@/health/useHealthSources';
import { useSourceRefresh } from '@/health/useSourceRefresh';
import { GarminPermissionNotice } from '@/ui/GarminPermissionNotice';
import { Button, Card, ErrorNote, T } from '@/ui/ui';

/**
 * Refresh Garmin. Asks Garmin to resend recent data, then re-reads what is stored, so the charts
 * on screen update. One code path for More Garmin Stats and the Garmin connected cards.
 */
export function GarminRefreshButton({
  connected,
  tone = 'quiet',
  pendingLabel = REFRESH_GARMIN_PENDING,
  onRefreshed,
}: {
  connected: boolean;
  tone?: 'primary' | 'quiet';
  pendingLabel?: string;
  /** Called after a refresh that did not fail, to reload anything else the card shows. */
  onRefreshed?: () => void;
}) {
  const keys = useCallback(() => currentGarminActivityIds(), []);
  const refresh = useSourceRefresh({ apple: false, garmin: connected, noun: 'activity', keys });
  const done = useRef(onRefreshed);
  done.current = onRefreshed;
  useEffect(() => {
    if (refresh.updatedAt) done.current?.();
  }, [refresh.updatedAt]);
  if (!connected) return null;
  return (
    <View style={{ gap: 6, alignSelf: 'stretch' }}>
      <Button
        label={REFRESH_GARMIN}
        tone={tone}
        pending={refresh.refreshing}
        disabled={refresh.refreshing}
        pendingLabel={pendingLabel}
        onPress={refresh.run}
      />
      {refresh.updatedAt && !refresh.refreshing ? <T variant="muted">{refreshedAtLine(formatUkTime(refresh.updatedAt))}</T> : null}
      {refresh.result ? <T variant="muted">{refresh.result}</T> : null}
      <ErrorNote>{refresh.error}</ErrorNote>
      {refresh.permission ? <GarminPermissionNotice force /> : null}
    </View>
  );
}

/** More Garmin Stats. Garmin only. */
export function GarminRefreshCard({ connected }: { connected: boolean }) {
  if (!connected) return null;
  return (
    <Card>
      <GarminRefreshButton connected={connected} />
    </Card>
  );
}
