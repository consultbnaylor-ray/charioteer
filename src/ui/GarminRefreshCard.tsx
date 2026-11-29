import { useCallback } from 'react';

import { REFRESH_GARMIN, REFRESH_GARMIN_PENDING } from '@/domain/recordedRoutes';
import { currentGarminActivityIds } from '@/health/useHealthSources';
import { useSourceRefresh } from '@/health/useSourceRefresh';
import { GarminPermissionNotice } from '@/ui/GarminPermissionNotice';
import { Button, Card, ErrorNote, T } from '@/ui/ui';

/** Asks Garmin to resend recent data, then re-reads what is stored. Garmin only. */
export function GarminRefreshCard({ connected }: { connected: boolean }) {
  const keys = useCallback(() => currentGarminActivityIds(), []);
  const refresh = useSourceRefresh({ apple: false, garmin: connected, noun: 'activity', keys });
  if (!connected) return null;
  return (
    <Card>
      <Button
        label={REFRESH_GARMIN}
        tone="quiet"
        pending={refresh.refreshing}
        pendingLabel={REFRESH_GARMIN_PENDING}
        onPress={refresh.run}
      />
      {refresh.result ? <T variant="muted">{refresh.result}</T> : null}
      <ErrorNote>{refresh.error}</ErrorNote>
      {refresh.permission ? <GarminPermissionNotice force /> : null}
    </Card>
  );
}
