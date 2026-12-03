import { THUMOS_GARMIN_NOTE } from '@/domain/garminConnect';
import { T } from '@/ui/ui';

/** One short line when this Thumos reply was built from Garmin readings. */
export function ThumosGarminNote({ show }: { show: boolean }) {
  if (!show) return null;
  return <T variant="muted">{THUMOS_GARMIN_NOTE}</T>;
}
