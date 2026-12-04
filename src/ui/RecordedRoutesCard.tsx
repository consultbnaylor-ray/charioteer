import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  RECORDED_ROUTES_EMPTY,
  RECORDED_ROUTES_INTRO,
  RECORDED_ROUTES_SHOWN,
  RECORDED_ROUTES_TITLE,
  REFRESH_ROUTES,
  REFRESH_ROUTES_PENDING,
  recordedRouteRows,
  sessionKeys,
} from '@/domain/recordedRoutes';
import { VIEW_ROUTE_MAP, type DistanceUnit } from '@/domain/workoutRoute';
import { loadDistanceUnit } from '@/health/distanceUnit';
import { currentMergedWorkouts, useHealthSources } from '@/health/useHealthSources';
import { useSourceRefresh } from '@/health/useSourceRefresh';
import { AppleHealthLabel, GarminAttribution } from '@/ui/GarminAttribution';
import { GarminPermissionNotice } from '@/ui/GarminPermissionNotice';
import { Button, Card, ErrorNote, T } from '@/ui/ui';

/** Garmin and Apple Health outdoor sessions, one full-width card, with one refresh. */
export function RecordedRoutesCard() {
  const router = useRouter();
  const { workouts, readings, ready } = useHealthSources();
  const [unit, setUnit] = useState<DistanceUnit>('km');
  const [all, setAll] = useState(false);
  const keys = useCallback(() => sessionKeys(currentMergedWorkouts().filter((workout) => workout.routeExpected)), []);
  const refresh = useSourceRefresh({ apple: true, garmin: readings.connected, noun: 'route', keys });

  useEffect(() => {
    void loadDistanceUnit().then(setUnit);
  }, []);

  const rows = useMemo(
    () => recordedRouteRows(workouts, readings.activityDetails ?? [], unit),
    [readings.activityDetails, unit, workouts],
  );
  const shown = all ? rows : rows.slice(0, RECORDED_ROUTES_SHOWN);

  return (
    <Card>
      <T variant="label">{RECORDED_ROUTES_TITLE}</T>
      <T variant="muted">{RECORDED_ROUTES_INTRO}</T>
      <Button
        label={REFRESH_ROUTES}
        tone="quiet"
        pending={refresh.refreshing}
        pendingLabel={REFRESH_ROUTES_PENDING}
        onPress={refresh.run}
      />
      {refresh.result ? <T variant="muted">{refresh.result}</T> : null}
      <ErrorNote>{refresh.error}</ErrorNote>
      {refresh.permission ? <GarminPermissionNotice force /> : null}
      {!ready ? <T variant="muted">Checking recorded workouts.</T> : null}
      {ready && rows.length === 0 ? <T variant="muted">{RECORDED_ROUTES_EMPTY}</T> : null}
      {shown.map((row) => (
        <Pressable
          key={row.id}
          accessibilityRole="button"
          accessibilityLabel={`${VIEW_ROUTE_MAP}, ${row.title}, ${row.line}`}
          onPress={() => router.push(`/workout/${encodeURIComponent(row.id)}` as never)}
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <View style={{ gap: 2 }}>
            <T style={{ textDecorationLine: 'underline' }}>{`${VIEW_ROUTE_MAP}: ${row.title}`}</T>
            {row.garmin ? <GarminAttribution model={row.deviceName} /> : null}
            {row.apple ? <AppleHealthLabel /> : null}
            <T>{row.line}</T>
          </View>
        </Pressable>
      ))}
      {rows.length > RECORDED_ROUTES_SHOWN ? (
        <Button
          label={all ? 'Show fewer recorded sessions' : `Show all ${rows.length} recorded sessions`}
          tone="quiet"
          onPress={() => setAll((value) => !value)}
        />
      ) : null}
    </Card>
  );
}
