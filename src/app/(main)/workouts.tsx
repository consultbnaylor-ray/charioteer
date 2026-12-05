import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Platform } from 'react-native';
import { useCallback, useState } from 'react';

import { useSnapshot } from '@/data';
import { appleDayValues, appleDistanceDays } from '@/domain/dailyActivity';
import { GUIDED_ROUTINES_ENABLED } from '@/domain/guidedRoutinesFlag';
import { LIVE_SESSION_ENABLED } from '@/domain/liveSessionFlag';
import { garminStoredMark, latestGarminDailyDay } from '@/domain/healthRefresh';
import { exercisePermissionMissing, type HealthVisibilityReport } from '@/domain/healthVisibility';
import { GuidedRoutinesEntry } from '@/features/routines/RoutineBrowse';
import { readHealthVisibility } from '@/health/visibility';
import { useHealthSources } from '@/health/useHealthSources';
import { HealthRefreshBar, useManualHealthRefresh } from '@/ui/HealthRefresh';
import { GarminPermissionNotice } from '@/ui/GarminPermissionNotice';
import { WorkoutCalendar } from '@/ui/WorkoutCalendar';
import { WorkoutList } from '@/ui/WorkoutList';
import { workoutsEmptyNotices } from '@/domain/missingData';
import { MissingDataNotice } from '@/ui/MissingDataNotice';
import { Button, Card, Screen } from '@/ui/ui';

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

export default function WorkoutsScreen() {
  const router = useRouter();
  const snap = useSnapshot();
  const { workouts, readings, activity } = useHealthSources();
  const manual = useManualHealthRefresh(readings.connected);
  const params = useLocalSearchParams<{ planDay?: string; planNonce?: string; planOutdoor?: string }>();
  const [visibility, setVisibility] = useState<HealthVisibilityReport | null>(null);
  useFocusEffect(useCallback(() => {
    let live = true;
    void readHealthVisibility()
      .then((report) => {
        if (live) setVisibility(report);
      })
      .catch(() => {
        if (live) setVisibility(null);
      });
    return () => {
      live = false;
    };
  }, []));
  if (!snap.profile) return null;
  const ios = Platform.OS === 'ios';
  const workoutsRow = visibility?.kind === 'ready' ? visibility.rows.find((row) => row.type === 'HKWorkoutTypeIdentifier') : undefined;
  const emptyNotices = workoutsEmptyNotices({
    consent: Boolean(snap.profile.consentHealth),
    ios,
    healthReady: ios && visibility?.kind === 'ready',
    appleAccess: !ios ? 'web' : visibility?.kind === 'unavailable' ? 'unavailable' : workoutsRow?.asked === 'no' ? 'prompt' : visibility?.kind === 'ready' ? 'connected' : null,
    garmin: {
      connected: readings.connected,
      needsPermissions: readings.needsPermissions,
      lastPushAt: readings.lastPushAt,
      dailyCount: readings.dailies.length,
      activityCount: readings.activities.length,
    },
    workoutCount: workouts.length,
    now: Date.now(),
  });
  const planDayRaw = one(params.planDay);
  const planDay = /^\d{4}-\d{2}-\d{2}$/.test(planDayRaw) ? planDayRaw : null;
  const planNonce = Number(one(params.planNonce)) || 0;
  const planOutdoorNonce = Number(one(params.planOutdoor)) || 0;
  const storedExercise = appleDayValues(snap.health, 'exercise_minutes');
  const storedEnergy = appleDayValues(snap.health, 'active_energy');

  return (
    <Screen
      eyebrow="Health"
      title="Workouts"
      intro="Workout History. Tap a day to see that day."
      refreshing={manual.refreshing}
      onRefresh={() => void manual.run()}
    >
      <HealthRefreshBar
        refreshing={manual.refreshing}
        appleCheckedAt={manual.appleCheckedAt}
        garminConnected={readings.connected}
        garminReceivedAt={readings.lastPushAt}
        latestDailyDay={latestGarminDailyDay(readings.dailies.map((day) => day.calendarDate))}
        garminMark={garminStoredMark(readings)}
        error={manual.error}
        permission={manual.permission}
        history={manual.history}
        garminNote={manual.garminNote}
        onPress={() => void manual.run()}
      />
      <GarminPermissionNotice />
      {emptyNotices.length > 0 ? (
        <Card>
          {emptyNotices.map((notice) => (
            <MissingDataNotice key={notice.id} notice={notice} onRefresh={() => void manual.run()} refreshing={manual.refreshing} />
          ))}
        </Card>
      ) : null}
      {GUIDED_ROUTINES_ENABLED ? <GuidedRoutinesEntry onPress={() => router.push('/routines')} /> : null}
      {LIVE_SESSION_ENABLED ? <Button label="Start live session" onPress={() => router.push('/gym-session' as never)} /> : null}
      <Button label="Back" tone="quiet" onPress={() => router.back()} />
      <WorkoutCalendar
        planDay={planDay}
        planNonce={planNonce}
        planOutdoorNonce={planOutdoorNonce}
        workouts={workouts}
        age={snap.nutrition.goalAge}
      />
      <WorkoutList
        garminConnected={readings.connected}
        workouts={workouts}
        age={snap.nutrition.goalAge}
        consent={snap.profile.consentHealth}
        exerciseMinutes={storedExercise.length ? storedExercise : activity.exerciseMinutes}
        activeKcal={storedEnergy.length ? storedEnergy : activity.activeKcal}
        appleDistance={appleDistanceDays(snap.health)}
        dailies={readings.dailies}
        steps={appleDayValues(snap.health, 'steps')}
        restingHeart={appleDayValues(snap.health, 'resting_heart_rate')}
        sleep={readings.sleep}
        respiration={readings.respiration}
        pulseOx={readings.pulseOx}
        hrv={readings.hrv}
        userMetrics={readings.userMetrics}
        bloodPressure={readings.bloodPressure}
        bodyComp={readings.bodyComp}
        skinTemp={readings.skinTemp}
        stress={readings.stress}
        epochs={readings.epochs}
        healthSnapshot={readings.healthSnapshot}
        moveIq={readings.moveIq}
        activityDetails={readings.activityDetails}
        sex={snap.nutrition.goalSex}
        goal={snap.nutrition.goal}
        exercisePermissionMissing={exercisePermissionMissing(visibility)}
      />
    </Screen>
  );
}
