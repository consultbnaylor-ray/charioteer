import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { useRepository, useSnapshot } from '@/data';
import { recentCheckInDays } from '@/domain/checkIns';
import { currentRestingHeartRate } from '@/domain/currentResting';
import { appleDayValues, appleDistanceDays, calorieSeries, distanceSeries, exerciseSeries, restingSeries, weekDistanceSummary, type DailyActivityPoint } from '@/domain/dailyActivity';
import { cardSourceFromPoints } from '@/domain/cardSource';
import { formatUkDate, formatUkLong, isoDay } from '@/domain/dates';
import { buildHealthInsights } from '@/domain/healthInsights';
import { londonDay } from '@/domain/healthInsights';
import { dayItems, sumItems } from '@/domain/nutrition';
import { withPlannedMinutes } from '@/domain/plannedSession';
import { moodStreakCount } from '@/domain/profileSharing';
import { shownError } from '@/domain/errors';
import { soberRecord } from '@/domain/soberRecord';
import { daysUntil, drinkFreeThisWeek, SUDDEN_STOP_WARNING, toggleDrinkFreeDay } from '@/domain/stage';
import { useHealthSources } from '@/health/useHealthSources';
import { AppleHealthLabel, GarminAttribution, GarminChartSentence } from '@/ui/GarminAttribution';
import { GlanceSheet, RestingMeaningBody, StatTrio } from '@/ui/GlanceSheet';
import { GlowRing, MiniBars, MoodMarks, Sparkline, numberRangeLine, useReduceMotion } from '@/ui/gridChrome';
import { SOBER_RING_SIZE, SOBER_RING_STROKE, soberRingFit } from '@/ui/soberRingFit';
import { TodayInsightRow } from '@/ui/HealthInsightRow';
import { DataMeaning } from '@/ui/MoreInfo';
import { ChartMeaningCopy, chartWindowBucket, ReadingChart } from '@/ui/ReadingChart';
import { EXPLORING_CARD_HEADLINE, EXPLORING_CARD_LINE, quitCountdown, READY_DATE_HREF, READY_DATE_LABEL, stageRingContent, todayHero } from '@/ui/todayGlanceStage';
import { useAppTheme } from '@/ui/theme';
import { distanceGlanceLines, fittedCaptionSize } from '@/ui/todayGlanceLayout';
import { Card, T } from '@/ui/ui';
import { Button, ErrorNote } from '@/ui/ui';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function shortDay(iso: string): string {
  const [, month, day] = iso.split('-').map(Number);
  return `${day ?? 1} ${MONTHS[(month ?? 1) - 1] ?? ''}`;
}

function WeekCredit({ points }: { points: readonly DailyActivityPoint[] }) {
  const source = cardSourceFromPoints(points);
  if (source !== 'garmin' && source !== 'both' && source !== 'apple') return null;
  return (
    <View style={{ gap: 4 }}>
      {source === 'apple' ? <AppleHealthLabel /> : <GarminAttribution />}
      {source === 'both' ? <AppleHealthLabel /> : null}
      <GarminChartSentence source={source} />
    </View>
  );
}

function ReadingCredit({ source }: { source: 'garmin' | 'apple' | null }) {
  if (source === 'garmin') return <GarminAttribution />;
  if (source === 'apple') return <AppleHealthLabel />;
  return null;
}

/** One line. The figure shrinks instead of wrapping when the tile is narrow. */
function TileFigure({ children, size = 34 }: { children: ReactNode; size?: number }) {
  const theme = useAppTheme();
  return (
    <T
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.5}
      style={{ width: '100%', fontFamily: theme.font.display, fontSize: size * theme.scale, lineHeight: (size + 4) * theme.scale }}
    >
      {children}
    </T>
  );
}

/** The sparkline and week bars take the card's inner width. */
function ChartSlot({ children }: { children: (width: number) => ReactNode }) {
  const [width, setWidth] = useState(0);
  return (
    <View
      style={{ alignSelf: 'stretch', height: 34 }}
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.width);
        if (next > 0 && next !== width) setWidth(next);
      }}
    >
      {width > 0 ? children(width) : null}
    </View>
  );
}

function peakIndex(points: readonly { value: number }[]): number {
  let best = 0;
  let index = -1;
  points.forEach((point, item) => {
    if (point.value > best) {
      best = point.value;
      index = item;
    }
  });
  return index;
}

/** One existing sentence, shrunk to the tile width instead of wrapping word by word. */
function Caption({ children, lines = 1 }: { children: string; lines?: number }) {
  const theme = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const [box, setBox] = useState(0);
  const base = 15 * theme.scale * Math.min(Math.max(fontScale || 1, 0.85), 2);
  const size = fittedCaptionSize(children, box, base, lines);
  return (
    <View
      style={{ alignSelf: 'stretch' }}
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.width);
        if (next > 0 && next !== box) setBox(next);
      }}
    >
      <T
        variant="muted"
        numberOfLines={lines}
        adjustsFontSizeToFit
        minimumFontScale={0.4}
        maxFontSizeMultiplier={1}
        style={{ width: '100%', fontSize: size, lineHeight: size + 5 }}
      >
        {children}
      </T>
    </View>
  );
}

function dateLine(now: Date): string {
  const weekday = now.toLocaleDateString('en-GB', { weekday: 'long' });
  const month = now.toLocaleDateString('en-GB', { month: 'short' });
  return `${weekday} ${now.getDate()} ${month}`;
}

function dayPart(now: Date): string {
  const hour = now.getHours();
  if (hour < 12) return 'Morning';
  if (hour < 18) return 'Afternoon';
  return 'Evening';
}

/**
 * The first screen of Today: one sober ring, four tiles, and one line.
 * Every number comes from the account. An empty tile stays empty.
 */
export function TodayGlance({ now, onCorrectDate }: { now: Date; onCorrectDate: () => void }) {
  const theme = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const reduce = useReduceMotion();
  const router = useRouter();
  const snap = useSnapshot();
  const { samples, readings, workouts } = useHealthSources();
  const [restingOpen, setRestingOpen] = useState(false);
  const profile = snap.profile;
  if (!profile) return null;
  const soberHero = todayHero(profile.stage) === 'sober';
  const readyRing = stageRingContent({
    stage: profile.stage,
    quitDays: profile.plannedQuitAt ? daysUntil(profile.plannedQuitAt, now) : null,
    drinkFreeDays: drinkFreeThisWeek(profile.drinkFreeOn, now),
  });

  const started = profile.sobrietyStartedAt ? new Date(profile.sobrietyStartedAt) : null;
  const record = soberRecord(started, snap.relapses, now);
  const showTotal = record.streakDays === 0 && record.totalDays > 0;
  const hero = showTotal ? record.totalDays : record.streakDays;
  const heroLabel = showTotal ? 'Total days' : 'Days sober';
  const name = profile.displayName || 'Friend';
  const london = londonDay(now);
  const localDay = isoDay(now);
  const resting = currentRestingHeartRate({
    today: london,
    garmin: readings.dailies.map((day) => ({ day: day.calendarDate, value: day.restingHeartRateBpm })),
    samples,
  });
  const restingPoints = restingSeries(london, 7, appleDayValues(samples, 'resting_heart_rate'), readings.dailies)
    .filter((point) => point.value > 0 && point.empty !== true);
  const distancePoints = distanceSeries(london, 7, readings.dailies, appleDistanceDays(samples));
  const distance = weekDistanceSummary(distancePoints, london, now);
  const exerciseWeek = exerciseSeries(london, 7, appleDayValues(samples, 'exercise_minutes'), readings.dailies);
  const calorieWeek = calorieSeries(london, 7, appleDayValues(samples, 'active_energy'), readings.dailies);
  const exerciseTotal = exerciseWeek.reduce((sum, point) => sum + point.value, 0);
  const calorieTotal = calorieWeek.reduce((sum, point) => sum + point.value, 0);
  const hasExercise = exerciseTotal > 0;
  const hasCalories = calorieTotal > 0;
  const bestDistance = distancePoints.reduce((best, point) => (point.value > best ? point.value : best), 0);
  const proteinItems = dayItems(snap.foodLogs, london);
  const protein = proteinItems.length ? Math.round(sumItems(proteinItems).proteinG) : 0;
  const proteinTarget = snap.nutrition.proteinTarget;
  const proteinFill = proteinTarget && proteinTarget > 0 ? Math.min(1, protein / proteinTarget) : protein > 0 ? 1 : 0;
  const week = recentCheckInDays(snap.checkIns, now);
  const run = moodStreakCount(snap.checkIns, localDay);
  const headlines = buildHealthInsights({
    today: london,
    samples: withPlannedMinutes(samples, snap.plannedSessions, workouts),
    soberOn: started ? isoDay(started) : null,
    stage: profile.stage,
  }).headlines;
  const restingLine = numberRangeLine(restingPoints.map((point) => point.value), 'bpm');
  const insight = headlines[0] ?? restingLine ?? 'Not enough readings yet to compare the last 7 days with the 7 before.';
  const glow = reduce ? undefined : {
    textShadowColor: theme.grid.sobriety,
    textShadowRadius: 8,
    textShadowOffset: { width: 0, height: 0 },
  };
  const ringFit = soberRingFit(theme.scale, fontScale);
  const restingValues = restingPoints.map((point) => point.value);
  const restingLow = restingValues.length ? Math.min(...restingValues) : null;
  const restingHigh = restingValues.length ? Math.max(...restingValues) : null;
  const restingAvg = restingValues.length ? Math.round(restingValues.reduce((sum, value) => sum + value, 0) / restingValues.length) : null;

  const leadWithStats = profile.stage === 'exploring';
  const ringCard = (
      <Card compact style={{ borderColor: theme.grid.sobriety }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {soberHero ? (
          <GlowRing size={SOBER_RING_SIZE} strokeWidth={SOBER_RING_STROKE} fill={started ? record.nextFill : 0} color={theme.grid.sobriety} track={theme.scheme === 'dark' ? '#1E2624' : theme.colors.line}>
            <View style={{ width: ringFit.width, alignItems: 'center' }}>
              <T
                variant="display"
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.3}
                maxFontSizeMultiplier={1}
                style={[{ width: '100%', textAlign: 'center', fontSize: 40 * ringFit.scale, lineHeight: 44 * ringFit.scale }, glow]}
              >
                {hero}
              </T>
              <T
                variant="label"
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.3}
                maxFontSizeMultiplier={1}
                style={{
                  width: '100%',
                  textAlign: 'center',
                  marginTop: ringFit.labelLift,
                  letterSpacing: ringFit.letterSpacing,
                  fontSize: 12 * ringFit.scale * ringFit.labelScale,
                  lineHeight: 16 * ringFit.scale,
                }}
              >
                {heroLabel}
              </T>
            </View>
          </GlowRing>
          ) : readyRing ? (
            <StageGlanceRing figure={readyRing.figure} label={readyRing.label} fill={readyRing.fill} />
          ) : null}
          <View style={{ flex: 1, gap: 6 }}>
            {soberHero ? (
            <>
            <T variant="label" style={{ color: theme.grid.sobriety }}>Next milestone</T>
            <T variant="title" style={{ textTransform: 'uppercase' }}>{record.next ? record.next.label : 'A year and on'}</T>
            <T variant="muted">
              {record.daysToNext == null ? 'Set a start date' : record.daysToNext === 0 ? 'Reached' : `${record.daysToNext} to go`}
              {started ? ` · since ${formatUkDate(started)}` : ''}
            </T>
            {showTotal ? <T>This stretch just started. Your total and badges stay.</T> : null}
            {record.streakDays === 0 && record.totalDays === 0 ? <T>The clock has just started.</T> : null}
            <Pressable accessibilityRole="button" accessibilityLabel="Open milestones" onPress={() => router.push('/milestones' as never)} style={{ minHeight: 44, justifyContent: 'center' }}>
              <T style={{ color: theme.grid.sobriety, fontFamily: theme.font.bodyStrong, letterSpacing: 1.1 }}>MILESTONES</T>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Correct the sober start date" onPress={onCorrectDate} style={{ minHeight: 44, justifyContent: 'center' }}>
              <T variant="muted">Correct the date</T>
            </Pressable>
            </>
            ) : (
              <ReadyGlanceHero now={now} />
            )}
          </View>
        </View>
        {profile.stage === 'trying_to_stop' ? <T>{SUDDEN_STOP_WARNING}</T> : null}
      </Card>
  );

  return (
    <View style={{ gap: 12 }}>
      <View>
        <T variant="label">{dateLine(now)}</T>
        <T variant="display" style={{ textTransform: 'uppercase' }}>{dayPart(now)}, {name}</T>
      </View>
      {leadWithStats ? null : ringCard}
      <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
          <Card compact style={{ flex: 1, borderColor: theme.grid.heart }}>
            <Pressable accessibilityRole="button" accessibilityLabel="More about resting heart rate" onPress={() => setRestingOpen(true)} style={{ gap: 4, minHeight: 44, flex: 1 }}>
              <T variant="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color: theme.grid.heart }}>Resting HR</T>
              <TileFigure>{resting ? resting.value : '—'}</TileFigure>
              <Caption>{resting ? 'bpm' : 'No reading yet'}</Caption>
              <ChartSlot>
                {(width) => <Sparkline values={restingValues} color={theme.grid.heart} width={width} />}
              </ChartSlot>
              <ReadingCredit source={resting?.source ?? null} />
              <Caption>{resting ? shortDay(resting.day) : 'No reading yet'}</Caption>
            </Pressable>
          </Card>
        </View>
        <View style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
          <Card compact style={{ flex: 1, borderColor: theme.grid.activity }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Open distance" onPress={() => router.push('/health' as never)} style={{ gap: 4, minHeight: 44, flex: 1 }}>
              <T variant="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color: theme.grid.activity }}>Distance</T>
              {distance ? (
                <>
                  <TileFigure>{distance.total.replace(' km', '')}</TileFigure>
                  <Caption>km this week</Caption>
                  <ChartSlot>
                    {(width) => (
                      <MiniBars
                        values={distancePoints.map((point) => point.value)}
                        color={theme.grid.activity}
                        width={width}
                        bestIndex={distancePoints.findIndex((point) => point.value === bestDistance && bestDistance > 0)}
                        dimIndex={distancePoints.findIndex((point) => point.day === london)}
                      />
                    )}
                  </ChartSlot>
                  {distanceGlanceLines(distance.line).map((line, index) => (
                    <Caption key={line} lines={index === 0 ? 2 : 1}>{line}</Caption>
                  ))}
                </>
              ) : (
                <EmptyActivity values={distancePoints.map((point) => point.value)} color={theme.grid.activity} />
              )}
            </Pressable>
          </Card>
        </View>
      </View>
      <Card compact style={{ alignSelf: 'stretch', borderColor: theme.grid.activity }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Open exercise minutes" onPress={() => router.push('/health' as never)} style={{ gap: 4, minHeight: 44 }}>
              <T variant="label" style={{ color: theme.grid.activity }}>Exercise minutes</T>
          {hasExercise ? (
            <>
              <TileFigure>{Math.round(exerciseTotal)}</TileFigure>
              <WeekCredit points={exerciseWeek} />
              <ChartSlot>
                {(width) => (
                  <MiniBars
                    values={exerciseWeek.map((point) => point.value)}
                    color={theme.grid.activity}
                    width={width}
                    bestIndex={peakIndex(exerciseWeek)}
                    dimIndex={exerciseWeek.findIndex((point) => point.day === london)}
                  />
                )}
              </ChartSlot>
            </>
          ) : (
            <EmptyActivity values={exerciseWeek.map((point) => point.value)} color={theme.grid.activity} />
          )}
        </Pressable>
      </Card>
      <Card compact style={{ alignSelf: 'stretch', borderColor: theme.grid.activity }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Open active calories" onPress={() => router.push('/health' as never)} style={{ gap: 4, minHeight: 44 }}>
              <T variant="label" style={{ color: theme.grid.activity }}>Active calories</T>
          {hasCalories ? (
            <>
              <TileFigure>{Math.round(calorieTotal)}</TileFigure>
              <WeekCredit points={calorieWeek} />
              <ChartSlot>
                {(width) => (
                  <MiniBars
                    values={calorieWeek.map((point) => point.value)}
                    color={theme.grid.activity}
                    width={width}
                    bestIndex={peakIndex(calorieWeek)}
                    dimIndex={calorieWeek.findIndex((point) => point.day === london)}
                  />
                )}
              </ChartSlot>
            </>
          ) : (
            <EmptyActivity values={calorieWeek.map((point) => point.value)} color={theme.grid.activity} />
          )}
        </Pressable>
      </Card>
      <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
          <Card compact style={{ flex: 1, borderColor: theme.grid.food }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Open nutrition" onPress={() => router.push('/nutrition' as never)} style={{ gap: 6, minHeight: 44, flex: 1 }}>
              <T variant="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color: theme.grid.food }}>Protein</T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <GlowRing size={54} strokeWidth={6} fill={proteinFill} color={theme.grid.food} track={theme.scheme === 'dark' ? '#2A2416' : theme.colors.line} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <TileFigure size={24}>{proteinItems.length ? protein : '—'}</TileFigure>
                  <Caption>{proteinTarget ? `of ${Math.round(proteinTarget)} g` : 'No target yet'}</Caption>
                </View>
              </View>
            </Pressable>
          </Card>
        </View>
        <View style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
          <Card compact style={{ flex: 1, borderColor: theme.grid.mind }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Open check-in" onPress={() => router.push('/check-in' as never)} style={{ gap: 4, minHeight: 44, flex: 1 }}>
              <T variant="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color: theme.grid.mind }}>Check-ins</T>
              <TileFigure>{run}</TileFigure>
              <Caption>{run === 1 ? 'day run' : 'day run'}</Caption>
              <MoodMarks values={week.map((day) => day.mood)} color={theme.grid.mind} />
              <Caption>Mood this week</Caption>
            </Pressable>
          </Card>
        </View>
      </View>
      {leadWithStats ? ringCard : null}
      <TodayInsightRow headlines={[insight]} />
      <GlanceSheet visible={restingOpen} title="Resting heart rate" onClose={() => setRestingOpen(false)}>
        <DataMeaning about="resting heart rate">
          <RestingMeaningBody />
          <ChartMeaningCopy bucket={chartWindowBucket(restingPoints[0]?.day ?? london, london)} aggregate="mean" />
        </DataMeaning>
        <T variant="display">{resting ? resting.value : '—'}</T>
        <ReadingCredit source={resting?.source ?? null} />
        <GarminChartSentence source={resting?.source === 'garmin' ? 'garmin' : null} />
        <T>{resting ? shortDay(resting.day) : 'No reading in the last 60 days.'}</T>
        {restingPoints.length > 1 ? (
          <ReadingChart
            title="Resting heart rate"
            source={resting?.source ?? null}
            points={restingPoints.map((point) => ({ day: point.day, value: point.value }))}
            start={restingPoints[0]?.day ?? london}
            end={london}
            unit="bpm"
            aggregate="mean"
            accent={theme.grid.heart}
            accessibilityLabel="Resting heart rate chart"
            meaning="none"
          />
        ) : (
          <T variant="muted">Not enough days for a chart yet.</T>
        )}
        {restingLow != null && restingAvg != null && restingHigh != null ? (
          <StatTrio low={String(restingLow)} average={String(restingAvg)} high={String(restingHigh)} unit="bpm" />
        ) : null}
        {restingLine ? <T>{restingLine}</T> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Month and year view" onPress={() => { setRestingOpen(false); router.push('/health' as never); }} style={{ minHeight: 44, justifyContent: 'center' }}>
          <T style={{ fontFamily: theme.font.bodyStrong }}>Month and year view</T>
        </Pressable>
      </GlanceSheet>
    </View>
  );
}

/** Dash, empty bars, and the same source line as an empty resting heart rate tile. */
function EmptyActivity({ values, color }: { values: number[]; color: string }) {
  return (
    <>
      <TileFigure>—</TileFigure>
      <Caption>No reading yet</Caption>
      <ChartSlot>
        {(width) => <MiniBars values={values} color={color} width={width} bestIndex={-1} dimIndex={null} />}
      </ChartSlot>
      <Caption>Garmin or Apple Health</Caption>
    </>
  );
}

/** Same ring size, stroke, and colour as the sober ring. The figure depends on the stage. */
function StageGlanceRing({ figure, label, fill }: { figure: string; label: string; fill: number }) {
  const theme = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const reduce = useReduceMotion();
  const ringFit = soberRingFit(theme.scale, fontScale);
  const glow = reduce ? undefined : {
    textShadowColor: theme.grid.sobriety,
    textShadowRadius: 8,
    textShadowOffset: { width: 0, height: 0 },
  };
  return (
    <GlowRing size={SOBER_RING_SIZE} strokeWidth={SOBER_RING_STROKE} fill={fill} color={theme.grid.sobriety} track={theme.scheme === 'dark' ? '#1E2624' : theme.colors.line}>
      <View style={{ width: ringFit.width, alignItems: 'center' }}>
        <T
          variant="display"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.3}
          maxFontSizeMultiplier={1}
          style={[{ width: '100%', textAlign: 'center', fontSize: 40 * ringFit.scale, lineHeight: 44 * ringFit.scale }, glow]}
        >
          {figure}
        </T>
        <T
          variant="label"
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.45}
          maxFontSizeMultiplier={1}
          style={{
            width: '100%',
            textAlign: 'center',
            marginTop: ringFit.labelLift,
            letterSpacing: label.length > 12 ? 0 : ringFit.letterSpacing,
            fontSize: 12 * ringFit.scale * (label.length > 12 ? 0.72 : ringFit.labelScale),
            lineHeight: 14 * ringFit.scale,
          }}
        >
          {label}
        </T>
      </View>
    </GlowRing>
  );
}

/** Copy beside the ring. The same stage words already used on Today and in onboarding, kept short. */
function ReadyGlanceHero({ now }: { now: Date }) {
  const theme = useAppTheme();
  const router = useRouter();
  const repo = useRepository();
  const profile = useSnapshot().profile;
  const [error, setError] = useState<string | null>(null);
  if (!profile || todayHero(profile.stage) === 'sober') return null;
  const todayKey = isoDay(now);
  const quitDays = profile.plannedQuitAt ? daysUntil(profile.plannedQuitAt, now) : null;
  return (
    <>
      {profile.stage === 'trying_to_stop' ? (
        <>
          <T variant="label" style={{ color: theme.grid.sobriety }}>Trying to stop</T>
          {profile.plannedQuitAt ? <T variant="muted">{formatUkLong(profile.plannedQuitAt)}</T> : <T>You can set a date when you are ready.</T>}
          {quitDays != null && quitDays < 0 ? <T variant="muted">{quitCountdown(quitDays)}</T> : null}
        </>
      ) : null}
      {profile.stage === 'cutting_down' ? (
        <>
          <T variant="label" style={{ color: theme.grid.sobriety }}>Cutting down</T>
          {profile.weeklyUnitsGoal != null ? <T variant="muted">Units goal: {profile.weeklyUnitsGoal} a week.</T> : null}
          <Button
            label={profile.drinkFreeOn.includes(todayKey) ? 'Today stays drink-free' : 'Mark today drink-free'}
            tone="quiet"
            onPress={() => {
              setError(null);
              void repo.updateProfile({ drinkFreeOn: toggleDrinkFreeDay(profile.drinkFreeOn, todayKey) }).catch((err: unknown) => {
                setError(shownError(err, 'Could not save.'));
              });
            }}
          />
        </>
      ) : null}
      {profile.stage === 'exploring' ? (
        <>
          <T style={{ color: theme.grid.sobriety, fontFamily: theme.font.bodyStrong }}>{EXPLORING_CARD_HEADLINE}</T>
          <T variant="muted">{EXPLORING_CARD_LINE}</T>
        </>
      ) : null}
      <Button label={READY_DATE_LABEL} tone="quiet" onPress={() => router.push(READY_DATE_HREF as never)} />
      <ErrorNote>{error}</ErrorNote>
    </>
  );
}
