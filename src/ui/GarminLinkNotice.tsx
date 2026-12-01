import type { GarminReadings } from '@/domain/garminConnect';
import { garminLinkNotice } from '@/domain/missingData';
import { MissingDataNotice } from '@/ui/MissingDataNotice';
import { Card } from '@/ui/ui';

/**
 * Garmin link lost (C2), never connected (C1, only where Garmin is the point), or connected
 * with no activities (C7). Permissions and sync age keep their own lines on the refresh bar.
 */
export function GarminLinkNotice({
  readings,
  onRefresh,
  refreshing,
  showNever = false,
  wantActivities = false,
}: {
  readings: Pick<GarminReadings, 'connected' | 'needsPermissions' | 'lastPushAt' | 'dailies' | 'activities'>;
  onRefresh?: () => void;
  refreshing?: boolean;
  showNever?: boolean;
  wantActivities?: boolean;
}) {
  const notice = garminLinkNotice(
    {
      connected: readings.connected,
      needsPermissions: readings.needsPermissions,
      lastPushAt: readings.lastPushAt,
      dailyCount: readings.dailies.length,
      activityCount: readings.activities.length,
    },
    { showNever, wantActivities },
  );
  if (!notice) return null;
  return (
    <Card>
      <MissingDataNotice notice={notice} onRefresh={onRefresh} refreshing={refreshing} />
    </Card>
  );
}
