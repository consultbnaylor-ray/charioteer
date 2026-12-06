import { Linking, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';

import { memo, useCallback, useMemo, useState } from 'react';
import {
  EXERCISE_GARMIN_CAPTION,
  INTENSITY_EMPTY,
  MINUTE_TYPE_CAPTION,
} from '@/domain/activityMinutes';
import {
  DAILY_ACTIVITY_CONSENT,
  DAILY_ACTIVITY_RINGS_HINT,
  DAILY_ACTIVITY_TAP_HINT,
  DAILY_ACTIVITY_TITLE,
  EXERCISE_PERMISSION_BUTTON,
  EXERCISE_PERMISSION_HINT,
  NO_STEPS_YET_TODAY,
  activeCaloriesLabel,
  calorieSeries,
  chartSourceCaption,
  footnoteWithoutAttribution,
  distanceSeries,
  activityAverageLine,
  activityBarAxis,
  activityFullDayStats,
  activityScaleLine,
  chartScalePeak,
  distanceText,
  weekDistanceSummary,
  exerciseChartCaption,
  exerciseSeries,
  floorsSeries,
  garminMinuteSeries,
  minuteTypeEmpty,
  mostInOneDay,
  rangeScaleLine,
  viewedDayHeading,
  hrvSdnnSeries,
  restingSeries,
  seriesHasValue,
  stepsSeries,
  type AppleDayValue,
  type DailyActivityPoint,
  sparseLineOnly,
} from '@/domain/dailyActivity';
import { emptyReadingsLine, hrvCardsToShow, resolvedCardSource, type CardSource } from '@/domain/cardSource';
import { showGarminOnlyChart, showMoreGarminStatsEntry, showSharedChart } from '@/domain/cardVisibility';
import { ACTIVITY_CHART_DEFINITIONS, type ActivityChartId } from '@/domain/activityChartCopy';
import {
  GARMIN_DETAILS_TITLE,
  activityChartGuide,
  distanceChartGuide,
  exerciseChartGuide,
  floorsChartGuide,
  garminBarPoints,
  garminDetailCharts,
  intensitySeries,
  APPLE_HRV_SOURCE,
  sdnnGuide,
  moderateChartGuide,
  movementPeriod,
  restingChartGuide,
  chartStepGoal,
  stepsChartGuide,
  stepResearchBand,
  RESTING_TYPICAL_HIGH,
  RESTING_TYPICAL_LOW,
  WHO_MODERATE_HIGH,
  WHO_MODERATE_LOW,
  vigorousChartGuide,
  activeEnergyChartGuide,
  type ChartGuide,
  type GarminChartInput,
} from '@/domain/garminCharts';
import { garminGetReadingSteps } from '@/domain/garminGetReadings';
import { VO2_GARMIN_PART } from '@/domain/vo2Estimate';
import { buildVo2HealthChart, VO2_APPLE_STEP, VO2_NO_READINGS_LEAD, vo2MeaningLines, type Vo2HealthChart, type Vo2HealthChartInput } from '@/domain/vo2HealthChart';
import { selectVo2HealthCard, showMoreGarminVo2Chart, vo2CardFaceNote, vo2CardSource, vo2FigureText } from '@/domain/vo2Card';
import type { MetricContext } from '@/domain/metricRegistry';
import type { GarminActivityDetail, GarminBloodPressure, GarminBodyComp, GarminDaily, GarminEpoch, GarminHealthSnapshot, GarminHrvSummary, GarminMoveIq, GarminPulseOx, GarminRespiration, GarminSkinTemp, GarminSleep, GarminStressDetail, GarminUserMetric } from '@/domain/garminConnect';
import type { NutritionGoal, NutritionSex } from '@/domain/nutrition';
import { crisisHelplines } from '@/data/catalogue';
import { restingFitnessComment } from '@/domain/restingFitness';
import { CHART_DIRECTION_HINT, chartBucketForPeriod, type ChartBucket } from '@/domain/readingChart';
import { useStatPeriod } from '@/health/useStatPeriod';
import { completedDayStats, londonToday, openDayFraction, periodDayCount } from '@/domain/statWindow';
import { workoutHistoryPeriod, WORKOUT_HISTORY_PERIODS } from '@/domain/workoutHistoryCharts';
import { openAppSettings } from '@/health/link';
import { MetricRatingLines, RatingChip } from '@/ui/MetricRating';
import { ExpandableRow } from '@/ui/ExpandableRow';
import { DataMeaning, MoreInfo } from '@/ui/MoreInfo';
import { HrvExplainer } from '@/ui/HrvExplainer';
import { goodZoneBand, statsToneColors } from '@/ui/statsPalette';
import { ChartMeaningCopy, ReadingChart } from '@/ui/ReadingChart';
import { StatPeriodToggle } from '@/ui/StatPeriodToggle';
import { chartAccent } from '@/ui/statsPalette';
import { useAppTheme } from '@/ui/theme';
import { activityTitleIcon } from '@/domain/statIcons';
import { ChartSectionHeading } from '@/ui/ChartSectionHeading';
import { GetReadingsSteps } from '@/ui/GetReadingsSteps';
import { HealthRangeBarView } from '@/ui/HealthRangeBar';
import { exerciseRangeBar, restingRangeBar, stepsRangeBar, vo2RangeBar, type HealthRangeBar } from '@/domain/healthRangeBar';
import type { FitnessGoal } from '@/domain/fitnessGoal';
import { Button, Card, T } from '@/ui/ui';

const BAR_HEIGHT = 88;

function sumPoints(points: readonly { value: number; empty?: boolean }[]): number | null {
  const values = points.flatMap((point) => (point.empty || !(point.value > 0) ? [] : [point.value]));
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0);
}

function chartContext(age: number | null, sex: NutritionSex | null, goal: NutritionGoal | null, windowDays: number, endDay: string): Partial<MetricContext> {
  return { age, sex, goal, realAge: age, windowDays, viewedDay: endDay === londonToday() ? 'today' : 'past' };
}

function dailyAverage(points: readonly DailyActivityPoint[], today: string): number | null {
  const stats = completedDayStats(points.map((point) => ({ day: point.day, value: point.empty ? 0 : point.value })), today);
  return stats.average == null ? null : Math.round(stats.average);
}

function latestRunningVo2(metrics: readonly GarminUserMetric[]): number | null {
  let day = '';
  let value: number | null = null;
  for (const row of metrics) {
    if (row.vo2Max == null || !(row.vo2Max > 0)) continue;
    if (row.calendarDate >= day) {
      day = row.calendarDate;
      value = row.vo2Max;
    }
  }
  return value;
}

function trendByChart(
  id: ActivityChartId,
  series: Record<ActivityChartId, readonly DailyActivityPoint[]>,
): readonly DailyActivityPoint[] {
  return series[id];
}

function RestingWarning({ text }: { text: string }) {
  const theme = useAppTheme();
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: '#FFE14A', borderWidth: 2, borderColor: '#1A1400', padding: 12, gap: 8 }}>
      <T style={{ color: '#1A1400', fontSize: 28, lineHeight: 32 }}>⚠</T>
      <T style={{ color: '#1A1400', fontFamily: theme.font.bodyStrong }}>{text}</T>
    </View>
  );
}

export function DailyActivityCharts({
  endDay,
  span,
  consent,
  exerciseMinutes,
  activeKcal,
  dailies,
  steps = [],
  restingHeart = [],
  sleep = [],
  respiration = [],
  pulseOx = [],
  hrv = [],
  userMetrics = [],
  bloodPressure = [],
  bodyComp = [],
  skinTemp = [],
  stress = [],
  epochs = [],
  healthSnapshot = [],
  moveIq = [],
  activityDetails = [],
  age = null,
  sex = null,
  goal = null,
  exercisePermissionMissing = false,
  garminConnected = false,
  appleDistance = [],
  onSelectDay,
}: {
  endDay: string;
  span: number;
  consent: boolean;
  exerciseMinutes: readonly AppleDayValue[];
  activeKcal: readonly AppleDayValue[];
  dailies: readonly GarminDaily[];
  steps?: readonly AppleDayValue[];
  restingHeart?: readonly AppleDayValue[];
  sleep?: readonly GarminSleep[];
  respiration?: readonly GarminRespiration[];
  pulseOx?: readonly GarminPulseOx[];
  hrv?: readonly GarminHrvSummary[];
  userMetrics?: readonly GarminUserMetric[];
  bloodPressure?: readonly GarminBloodPressure[];
  bodyComp?: readonly GarminBodyComp[];
  skinTemp?: readonly GarminSkinTemp[];
  stress?: readonly GarminStressDetail[];
  epochs?: readonly GarminEpoch[];
  healthSnapshot?: readonly GarminHealthSnapshot[];
  moveIq?: readonly GarminMoveIq[];
  activityDetails?: readonly GarminActivityDetail[];
  age?: number | null;
  sex?: NutritionSex | null;
  goal?: NutritionGoal | null;
  exercisePermissionMissing?: boolean;
  garminConnected?: boolean;
  /** Stored Apple walking, running, and cycling metres. */
  appleDistance?: readonly AppleDayValue[];
  /** Choosing a chart point opens that day. */
  onSelectDay?: (day: string) => void;
}) {
  const theme = useAppTheme();
  const [chartsOpen, setChartsOpen] = useState(false);
  const [sharedPeriod] = useStatPeriod();
  const trendPeriod = workoutHistoryPeriod(sharedPeriod);
  const trendDays = periodDayCount(trendPeriod);
  const trendEnd = londonToday();
  const pickDay = useCallback((day: string) => {
    onSelectDay?.(day);
  }, [onSelectDay]);
  const trendSteps = useMemo(() => stepsSeries(trendEnd, trendDays, steps, dailies), [trendEnd, trendDays, steps, dailies]);
  const trendExercise = useMemo(
    () => (consent ? exerciseSeries(trendEnd, trendDays, exerciseMinutes, dailies) : []),
    [consent, trendEnd, trendDays, exerciseMinutes, dailies],
  );
  const trendCalories = useMemo(
    () => (consent ? calorieSeries(trendEnd, trendDays, activeKcal, dailies) : []),
    [consent, trendEnd, trendDays, activeKcal, dailies],
  );
  const trendDistance = useMemo(
    () => distanceSeries(trendEnd, trendDays, dailies, appleDistance),
    [trendEnd, trendDays, dailies, appleDistance],
  );
  const trendModerate = useMemo(
    () => (consent ? garminMinuteSeries(trendEnd, trendDays, dailies, 'moderate') : []),
    [consent, trendEnd, trendDays, dailies],
  );
  const trendVigorous = useMemo(
    () => (consent ? garminMinuteSeries(trendEnd, trendDays, dailies, 'vigorous') : []),
    [consent, trendEnd, trendDays, dailies],
  );
  const trendHeart = useMemo(
    () => restingSeries(trendEnd, trendDays, restingHeart, dailies),
    [trendEnd, trendDays, restingHeart, dailies],
  );
  const period = trendPeriod;
  const exercise = trendExercise;
  const moderate = trendModerate;
  const vigorous = trendVigorous;
  const calories = trendCalories;
  const exerciseStats = activityFullDayStats(exercise, trendEnd);
  const moderateStats = activityFullDayStats(moderate, trendEnd);
  const vigorousStats = activityFullDayStats(vigorous, trendEnd);
  const calorieStats = activityFullDayStats(calories, trendEnd);
  const stepStats = activityFullDayStats(trendSteps, trendEnd);
  const exerciseDay = exercise.find((point) => point.day === endDay) ?? null;
  const calorieDay = calories.find((point) => point.day === endDay) ?? null;
  const restingRated = trendHeart.map((point) => (
    point.day === trendEnd ? { ...point, value: 0, empty: true } : point
  ));

  return (
    <View style={{ gap: 8 }}>
      <T variant="label">{DAILY_ACTIVITY_TITLE}</T>
      <T variant="muted">{viewedDayHeading(endDay, londonToday())}</T>
      <T variant="muted">{DAILY_ACTIVITY_RINGS_HINT}</T>
      <Card>
        <ExpandableRow
          label="Activity charts"
          expanded={chartsOpen}
          onPress={() => setChartsOpen((value) => !value)}
          hint={chartsOpen ? 'Hide' : 'Show'}
        />
        {chartsOpen ? (
          <View style={{ gap: 12, alignSelf: 'stretch' }}>
            <StatPeriodToggle periods={WORKOUT_HISTORY_PERIODS} selected={trendPeriod} />
            {ACTIVITY_CHART_DEFINITIONS.map((chart) => {
              const series = trendByChart(chart.id, {
                steps: trendSteps,
                exercise: trendExercise,
                moderate: trendModerate,
                distance: trendDistance,
                active_calories: trendCalories,
                resting_heart_rate: trendHeart,
              });
              return series.some((point) => point.value > 0) ? (
                <ReadingChart
                  key={chart.id}
                  title={chart.title}
                  explanation={chart.explanation}
                  points={series.filter((point) => point.value > 0).map((point) => ({ day: point.day, value: point.value }))}
                  start={series[0]?.day ?? trendEnd}
                  end={trendEnd}
                  unit={chart.unit}
                  aggregate="mean"
                  bucket={chartBucketForPeriod(trendPeriod)}
                  accent={chartAccent(chart.title, theme.scheme) ?? undefined}
                  accessibilityLabel={`${chart.title} chart`}
                  onSelectDay={pickDay}
                />
              ) : null;
            })}
            <T variant="muted">Not medical advice. Not a diagnosis.</T>
          </View>
        ) : null}
      </Card>
      {consent ? null : <T variant="muted">{DAILY_ACTIVITY_CONSENT}</T>}
      {seriesHasValue(exercise) ? (
      <ActivityBars
        framed={false}
        title="Exercise minutes"
        points={exercise}
        span={trendDays}
        unit="min"
        selected={endDay}
          source="both"
        rangeBars
        garminNote={exerciseChartCaption(exercise)}
        guide={exerciseChartGuide(period, chartContext(age, sex, goal, exerciseStats.days || trendDays, trendEnd), exerciseStats.sum)}
        onSelect={pickDay}
      />
      ) : null}
      {consent && seriesHasValue(moderate) ? (
        <MinuteTypeChart
          title="Moderate minutes"
          points={moderate}
          span={trendDays}
          selected={endDay}
          source="both"
          rangeBars
          emptyLine={minuteTypeEmpty('moderate')}
          guide={moderateChartGuide(chartContext(age, sex, goal, moderateStats.days || trendDays, trendEnd), moderateStats.sum)}
          onSelect={pickDay}
        />
      ) : null}
      {consent && seriesHasValue(vigorous) ? (
        <MinuteTypeChart
          title="Vigorous minutes"
          points={vigorous}
          span={trendDays}
          selected={endDay}
          source="both"
          rangeBars
          emptyLine={minuteTypeEmpty('vigorous')}
          guide={vigorousChartGuide(chartContext(age, sex, goal, vigorousStats.days || trendDays, trendEnd), vigorousStats.sum)}
          onSelect={pickDay}
        />
      ) : null}
      {exercisePermissionMissing ? (
        <View style={{ gap: 8 }}>
          <T>{EXERCISE_PERMISSION_HINT}</T>
          <Button label={EXERCISE_PERMISSION_BUTTON} onPress={() => void openAppSettings()} />
        </View>
      ) : null}
      {seriesHasValue(calories) ? (
      <ActivityBars
        framed={false}
        title="Active calories"
        points={calories}
        span={trendDays}
        unit="kcal"
        selected={endDay}
          source="both"
        rangeBars
        garminNote={chartSourceCaption(calories)}
        guide={activeEnergyChartGuide(chartContext(age, sex, goal, calorieStats.days || trendDays, trendEnd), calorieStats.average)}
        onSelect={pickDay}
      />
      ) : null}
      {seriesHasValue(trendSteps) ? (
        <ActivityBars
          framed={false}
          title="Steps"
          points={trendSteps}
          span={trendDays}
          unit="steps"
          selected={endDay}
          source="both"
          rangeBars
          garminNote={[chartSourceCaption(trendSteps), trendSteps.at(-1)?.label === NO_STEPS_YET_TODAY ? NO_STEPS_YET_TODAY : null].filter((line): line is string => line != null).join('\n') || null}
          guide={stepsChartGuide(
            period,
            chartStepGoal(trendSteps, dailies, trendEnd, period),
            age,
            stepStats.average == null ? null : Math.round(stepStats.average),
            chartContext(age, sex, goal, stepStats.days || trendDays, trendEnd),
          )}
          onSelect={pickDay}
        />
      ) : null}
      {seriesHasValue(trendDistance) ? (
        <ActivityBars
          framed={false}
          title="Distance"
          points={trendDistance}
          span={trendDays}
          unit="m"
          selected={endDay}
          source="both"
          rangeBars
          scale={mostDistance(trendDistance)}
          format={(point) => distanceText(point.value)}
          garminNote={chartSourceCaption(trendDistance)}
          guide={distanceChartGuide(period, trendDistance, chartContext(age, sex, goal, trendDays, trendEnd), trendEnd)}
          onSelect={pickDay}
        />
      ) : null}
      {seriesHasValue(trendHeart) ? (
        <ActivityBars
          framed={false}
          title="Resting heart rate"
          points={trendHeart}
          span={trendDays}
          unit="bpm"
          selected={endDay}
          source="both"
          rangeBars
          cumulative={false}
          garminNote={chartSourceCaption(trendHeart)}
          guide={restingChartGuide(period, restingRated, restingFitnessComment({
            today: trendEnd,
            resting: restingSeries(trendEnd, 30, restingHeart, dailies).flatMap((point) => (
              point.empty || point.value <= 0 ? [] : [{ day: point.day, bpm: point.value }]
            )),
            activity: dailies.flatMap((day) => (
              day.calendarDate ? [{
                day: day.calendarDate,
                moderateMinutes: day.moderateMinutes ?? 0,
                vigorousMinutes: day.vigorousMinutes ?? 0,
              }] : []
            )),
            vo2Max: latestRunningVo2(userMetrics),
            age,
            sex,
          }), chartContext(age, sex, goal, trendDays, trendEnd))}
          onSelect={pickDay}
        />
      ) : null}
      <T variant="muted">{DAILY_ACTIVITY_TAP_HINT}</T>
      <T variant="muted" style={{ textAlign: 'center' }}>{CHART_DIRECTION_HINT}</T>
      {exerciseDay && calorieDay ? (
        <View style={{ gap: 4 }}>
          <T>{exerciseDay.label}</T>
          <T>{activeCaloriesLabel(calorieDay.day, calorieDay.value, calorieDay.source)}</T>
        </View>
      ) : null}
      <MovementCharts
        garminConnected={garminConnected}
        framed={false}
        endDay={endDay}
        span={span}
        steps={steps}
        restingHeart={restingHeart}
        dailies={dailies}
        sleep={sleep}
        respiration={respiration}
        pulseOx={pulseOx}
        hrv={hrv}
        userMetrics={userMetrics}
        bloodPressure={bloodPressure}
        bodyComp={bodyComp}
        skinTemp={skinTemp}
        stress={stress}
        epochs={epochs}
        healthSnapshot={healthSnapshot}
        moveIq={moveIq}
        activityDetails={activityDetails}
        age={age}
        sex={sex}
        goal={goal}
        showIntensity={false}
        showHealthStats={false}
      />
    </View>
  );
}

export const MovementCharts = memo(function MovementCharts({
  endDay,
  span,
  steps,
  restingHeart,
  dailies,
  sleep,
  respiration,
  pulseOx,
  hrv,
  appleHrvSdnn = [],
  appleDistance = [],
  appleExercise = [],
  appleActiveKcal = [],
  userMetrics = [],
  bloodPressure = [],
  bodyComp = [],
  skinTemp = [],
  stress = [],
  epochs = [],
  healthSnapshot = [],
  moveIq = [],
  activityDetails = [],
  age = null,
  sex = null,
  goal = null,
  fitnessGoal = null,
  showIntensity = true,
  framed = true,
  showVo2Chart = true,
  detailsOnly = false,
  showHealthStats = true,
  garminConnected = false,
  healthVo2Samples,
}: {
  endDay: string;
  /** Set on Workouts, where that screen's 7 or 30 day control is the one the other charts use. */
  span?: number;
  steps: readonly AppleDayValue[];
  restingHeart: readonly AppleDayValue[];
  dailies: readonly GarminDaily[];
  sleep: readonly GarminSleep[];
  respiration: readonly GarminRespiration[];
  pulseOx: readonly GarminPulseOx[];
  hrv: readonly GarminHrvSummary[];
  appleHrvSdnn?: readonly AppleDayValue[];
  /** Stored Apple walking, running, and cycling metres. */
  appleDistance?: readonly AppleDayValue[];
  /** Stored Apple exercise minutes. */
  appleExercise?: readonly AppleDayValue[];
  /** Stored Apple active energy, kilocalories. */
  appleActiveKcal?: readonly AppleDayValue[];
  userMetrics?: readonly GarminUserMetric[];
  bloodPressure?: GarminChartInput['bloodPressure'];
  bodyComp?: GarminChartInput['bodyComp'];
  skinTemp?: GarminChartInput['skinTemp'];
  stress?: GarminChartInput['stress'];
  epochs?: GarminChartInput['epochs'];
  healthSnapshot?: GarminChartInput['healthSnapshot'];
  moveIq?: GarminChartInput['moveIq'];
  activityDetails?: GarminChartInput['activityDetails'];
  age?: number | null;
  sex?: NutritionSex | null;
  goal?: NutritionGoal | null;
  /** Fitness goal for the blue target band on the range bars. Null leaves the target off. */
  fitnessGoal?: FitnessGoal | null;
  showIntensity?: boolean;
  /** False when this block already sits inside a card, so the metrics do not gain a second edge. */
  framed?: boolean;
  /** False on Health Stats, which does not draw this chart. */
  showVo2Chart?: boolean;
  /** The More Garmin Stats screen. The main charts stay on Stats. */
  detailsOnly?: boolean;
  /**
   * Workouts already has its own exercise charts. Steps, distance, resting heart rate,
   * heart rate variability, fitness age, and the More Garmin Stats link stay on Health Stats.
   */
  showHealthStats?: boolean;
  /** False when Garmin is not linked, even if leftover dailies remain. */
  garminConnected?: boolean;
  /**
   * Health Stats VO2 max chart. Apple Health rows (and merged Garmin rows) for vo2_max.
   * Garmin running VO2 max comes from userMetrics. Unset leaves the chart off.
   */
  healthVo2Samples?: Vo2HealthChartInput['samples'];
}) {
  const theme = useAppTheme();
  const router = useRouter();
  const [sharedPeriod] = useStatPeriod();
  const chartWindow = movementPeriod(span, sharedPeriod);
  const [selected, setSelected] = useState<string | null>(null);
  const stepPoints = stepsSeries(endDay, chartWindow.days, steps, dailies);
  const distance = distanceSeries(endDay, chartWindow.days, dailies, appleDistance);
  const exercisePoints = exerciseSeries(endDay, chartWindow.days, appleExercise, dailies);
  const caloriePoints = calorieSeries(endDay, chartWindow.days, appleActiveKcal, dailies);
  const exerciseStats = activityFullDayStats(exercisePoints, endDay);
  const calorieStats = activityFullDayStats(caloriePoints, endDay);
  const floors = floorsSeries(endDay, chartWindow.days, dailies);
  const resting = restingSeries(endDay, chartWindow.days, restingHeart, dailies);
  const intensity = showIntensity ? intensitySeries(endDay, chartWindow.period, dailies) : [];
  const intensityBars = garminBarPoints(intensity);
  const moderate = showIntensity ? garminMinuteSeries(endDay, chartWindow.days, dailies, 'moderate') : [];
  const vigorous = showIntensity ? garminMinuteSeries(endDay, chartWindow.days, dailies, 'vigorous') : [];
  const detailCharts = garminDetailCharts({
    endDay,
    period: chartWindow.period,
    dailies,
    sleep,
    respiration,
    pulseOx,
    hrv,
    userMetrics,
    bloodPressure,
    bodyComp,
    skinTemp,
    stress,
    epochs,
    healthSnapshot,
    moveIq,
    activityDetails,
    age,
    sex,
    goal,
  });
  const minuteCtx = {
    ...chartContext(age, sex, goal, chartWindow.days, endDay),
    dayFraction: chartWindow.period === 'day' && endDay === londonToday() ? openDayFraction() : null,
  };
  const hrvChart = detailCharts.find((chart) => chart.id === 'hrv') ?? null;
  const vo2Card = healthVo2Samples && showHealthStats && !detailsOnly
    ? selectVo2HealthCard({ endDay, periodDays: chartWindow.days, garmin: userMetrics, samples: healthVo2Samples })
    : null;
  const vo2Health = vo2Card?.chart ?? null;
  const detailsVo2 = detailsOnly && showHealthStats
    ? buildVo2HealthChart({ endDay, periodDays: chartWindow.days, garmin: userMetrics, samples: healthVo2Samples ?? [] })
    : null;
  const showDetailsVo2 = showMoreGarminVo2Chart({ detailsOnly, readingCount: detailsVo2?.readingCount ?? 0 });
  const details = detailCharts.filter((chart) => {
    if (chart.id === 'hrv') return false;
    if (chart.id === 'vo2' && (showDetailsVo2 || !showVo2Chart)) return false;
    return true;
  });
  const fitnessChart = showGarminOnlyChart(
    garminConnected,
    Boolean(detailCharts.find((chart) => chart.id === 'fitness_age')),
  ) ? detailCharts.find((chart) => chart.id === 'fitness_age') ?? null : null;
  const foldDetails = garminConnected
    ? details.filter((chart) => chart.id !== 'fitness_age')
    : [];
  const sdnnPoints = hrvSdnnSeries(endDay, chartWindow.days, appleHrvSdnn);
  const hrvFaces = hrvCardsToShow({
    garminConnected,
    garminHasReadings: Boolean(hrvChart),
    appleHasReadings: seriesHasValue(sdnnPoints),
  });
  const green = statsToneColors(theme.scheme).good.ink;
  const targetCtx = { age, sex, goal, fitnessGoal };
  const stepGuide = stepsChartGuide(
    chartWindow.period,
    chartStepGoal(stepPoints, dailies, endDay, chartWindow.period),
    age,
    dailyAverage(stepPoints, londonToday()),
    minuteCtx,
  );
  function garminCard(chart: (typeof foldDetails)[number] | NonNullable<typeof fitnessChart>) {
    return (
      <ActivityBars
        key={chart.id}
        framed={framed}
        title={chart.title}
        points={garminBarPoints(chart.points)}
        span={chartWindow.days}
        unit={chart.unit}
        selected={selected}
        source="garmin"
        garminNote={null}
        guide={chart.guide}
        lead={chart.note}
        emptySteps={chart.steps ?? garminGetReadingSteps(chart.id)}
        emptyGarminLink
        cumulative={chart.id === 'epoch_minutes' || chart.id === 'move_iq' || chart.id === 'activity_detail' || chart.id === 'body_battery_charged' || chart.id === 'body_battery_drained'}
        onSelect={setSelected}
      />
    );
  }
  function vo2ChartCard(chart: Vo2HealthChart, note: string | null) {
    return (
      <ActivityBars
        framed={framed}
        title="VO2 max"
        points={chart.points}
        span={chart.days}
        unit="ml/kg/min"
        selected={selected}
        source={vo2CardSource(chart.latest, chart.points) ?? 'both'}
        scale={null}
        cumulative={false}
        divider={!framed}
        caption={chart.caption}
        figure={chart.latest ? vo2FigureText(chart.latest.value) : null}
        note={note}
        aboutTitle="About VO2 max"
        format={(point) => `${Math.round(point.value * 10) / 10}`}
        garminNote={chart.latest ? null : chart.sourceLine}
        meaningLines={chart.latest ? vo2MeaningLines({ chart, age, sex }) : null}
        // Health Stats only. More Garmin Stats keeps the plain Garmin chart.
        rangeBar={detailsOnly ? null : () => vo2RangeBar(chart.latest?.value ?? null, targetCtx)}
        lead={chart.latest ? null : VO2_NO_READINGS_LEAD}
        emptySteps={chart.latest ? null : [...garminGetReadingSteps('vo2'), VO2_APPLE_STEP]}
        emptyGarminLink={!chart.latest}
        onSelect={setSelected}
      />
    );
  }
  if (detailsOnly) {
    if (!garminConnected) return null;
    return (
      <View style={{ gap: 22 }}>
        {showDetailsVo2 && detailsVo2 ? vo2ChartCard(detailsVo2, VO2_GARMIN_PART) : null}
        {foldDetails.map((chart) => garminCard(chart))}
      </View>
    );
  }

  return (
    <View style={{ gap: framed ? 22 : 12 }}>
      {span == null ? (
        <Card>
          <StatPeriodToggle />
        </Card>
      ) : null}
      {showHealthStats && showSharedChart(seriesHasValue(stepPoints)) ? (
        <ActivityBars
          framed={framed}
          title="Steps"
          points={stepPoints}
          span={chartWindow.days}
          unit="steps"
          selected={selected}
          source="both"
          garminNote={[chartSourceCaption(stepPoints), stepPoints.at(-1)?.label === NO_STEPS_YET_TODAY ? NO_STEPS_YET_TODAY : null].filter((line): line is string => line != null).join('\n') || null}
          guide={stepGuide}
          rangeBar={(average) => stepsRangeBar(average, stepResearchBand(age), stepGuide.target?.value ?? null)}
          onSelect={setSelected}
        />
      ) : null}
      {vo2Health?.latest ? vo2ChartCard(vo2Health, vo2CardFaceNote(vo2Card?.source ?? null)) : null}
      {showHealthStats && showSharedChart(seriesHasValue(distance)) ? (
        <ActivityBars
          framed={framed}
          title="Distance"
          points={distance}
          span={chartWindow.days}
          unit="m"
          selected={selected}
          source="both"
          scale={mostDistance(distance)}
          format={(point) => distanceText(point.value)}
          garminNote={seriesHasValue(distance) ? chartSourceCaption(distance) : null}
          guide={seriesHasValue(distance) ? distanceChartGuide(chartWindow.period, distance, minuteCtx, londonToday()) : null}
          lead={seriesHasValue(distance) ? null : 'No distance yet.'}
          onSelect={setSelected}
        />
      ) : null}
      {showHealthStats && seriesHasValue(exercisePoints) ? (
        <ActivityBars
          framed={framed}
          title="Exercise minutes"
          points={exercisePoints}
          span={chartWindow.days}
          unit="min"
          selected={selected}
          source="both"
          garminNote={exerciseChartCaption(exercisePoints)}
          guide={exerciseChartGuide(chartWindow.period, minuteCtx, exerciseStats.sum)}
          rangeBar={(average) => exerciseRangeBar(average, { low: WHO_MODERATE_LOW, high: WHO_MODERATE_HIGH })}
          onSelect={setSelected}
        />
      ) : null}
      {showHealthStats && seriesHasValue(caloriePoints) ? (
        <ActivityBars
          framed={framed}
          title="Active calories"
          points={caloriePoints}
          span={chartWindow.days}
          unit="kcal"
          selected={selected}
          source="both"
          garminNote={chartSourceCaption(caloriePoints)}
          guide={activeEnergyChartGuide(minuteCtx, calorieStats.average)}
          onSelect={setSelected}
        />
      ) : null}
      {showGarminOnlyChart(garminConnected, seriesHasValue(floors)) ? (
        <ActivityBars
          framed={framed}
          title="Floors"
          points={floors}
          span={chartWindow.days}
          unit="floors"
          selected={selected}
          source="garmin"
          garminNote={chartSourceCaption(floors)}
          guide={floorsChartGuide(chartWindow.period, floors, minuteCtx, londonToday())}
          onSelect={setSelected}
        />
      ) : null}
      {showHealthStats && seriesHasValue(resting) ? (
        <ActivityBars
          framed={framed}
          title="Resting heart rate"
          points={resting}
          span={chartWindow.days}
          unit="bpm"
          selected={selected}
          source="both"
          garminNote={chartSourceCaption(resting)}
          cumulative={false}
          guide={restingChartGuide(chartWindow.period, resting, restingFitnessComment({
            today: endDay,
            resting: restingSeries(endDay, 30, restingHeart, dailies).flatMap((point) => (
              point.empty || point.value <= 0 ? [] : [{ day: point.day, bpm: point.value }]
            )),
            activity: dailies.flatMap((day) => (
              day.calendarDate ? [{
                day: day.calendarDate,
                moderateMinutes: day.moderateMinutes ?? 0,
                vigorousMinutes: day.vigorousMinutes ?? 0,
              }] : []
            )),
            vo2Max: latestRunningVo2(userMetrics),
            age,
            sex,
          }), minuteCtx)}
          rangeBar={(average) => restingRangeBar(average, targetCtx, { low: RESTING_TYPICAL_LOW, high: RESTING_TYPICAL_HIGH })}
          onSelect={setSelected}
        />
      ) : null}
      {showIntensity && seriesHasValue(intensityBars) ? (
        <ActivityBars
          framed={framed}
          title="Intensity minutes"
          points={intensityBars}
          span={chartWindow.days}
          unit="min"
          selected={selected}
          source="garmin"
          garminNote={EXERCISE_GARMIN_CAPTION}
          guide={activityChartGuide(chartWindow.period, minuteCtx, sumPoints(intensityBars))}
          onSelect={setSelected}
        />
      ) : null}
      {showIntensity && !seriesHasValue(intensityBars) ? (
        <MinuteTypeChart
          title="Intensity minutes"
          points={intensityBars}
          span={chartWindow.days}
          selected={selected}
          source="garmin"
          emptyLine={INTENSITY_EMPTY}
          guide={activityChartGuide(chartWindow.period, minuteCtx, null)}
          framed={framed}
          onSelect={setSelected}
        />
      ) : null}
      {showIntensity ? (
        <MinuteTypeChart
          title="Moderate minutes"
          points={moderate}
          span={chartWindow.days}
          selected={selected}
          emptyLine={minuteTypeEmpty('moderate')}
          guide={moderateChartGuide(minuteCtx, sumPoints(moderate))}
          framed={framed}
          onSelect={setSelected}
        />
      ) : null}
      {showIntensity ? (
        <MinuteTypeChart
          title="Vigorous minutes"
          points={vigorous}
          span={chartWindow.days}
          selected={selected}
          emptyLine={minuteTypeEmpty('vigorous')}
          guide={vigorousChartGuide(minuteCtx, sumPoints(vigorous))}
          framed={framed}
          onSelect={setSelected}
        />
      ) : null}
      {showHealthStats && hrvFaces.garmin === 'chart' && hrvChart ? (
        <ActivityBars
          framed={framed}
          title="Overnight HRV"
          points={garminBarPoints(hrvChart.points)}
          span={chartWindow.days}
          unit={hrvChart.unit}
          selected={selected}
          source="garmin"
          garminNote={null}
          guide={hrvChart.guide}
          cumulative={false}
          onSelect={setSelected}
        />
      ) : null}
      {showHealthStats && hrvFaces.apple === 'chart' ? (
        <ActivityBars
          framed={framed}
          title="Heart rate variability"
          points={sdnnPoints}
          span={chartWindow.days}
          unit="ms"
          selected={selected}
          source="apple"
          garminNote={APPLE_HRV_SOURCE}
          guide={sdnnGuide(chartWindow.period, sdnnPoints, minuteCtx, londonToday())}
          cumulative={false}
          onSelect={setSelected}
        />
      ) : null}
      {showHealthStats && (hrvFaces.garmin !== 'hide' || hrvFaces.apple !== 'hide') ? <HrvExplainer /> : null}
      {showHealthStats && fitnessChart ? garminCard(fitnessChart) : null}
      {showHealthStats && showMoreGarminStatsEntry(garminConnected) ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Garmin. ${GARMIN_DETAILS_TITLE}`}
          onPress={() => router.push('/garmin-stats' as never)}
          style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }}
        >
          <T style={{ color: theme.colors.ink, fontFamily: theme.font.bodyStrong, fontSize: 34 * theme.scale, lineHeight: 40 * theme.scale }}>Garmin</T>
          <T style={{ color: green, fontFamily: theme.font.bodyStrong, fontSize: 22 * theme.scale, lineHeight: 28 * theme.scale }}>{`→ ${GARMIN_DETAILS_TITLE}`}</T>
        </Pressable>
      ) : null}
      {span == null ? <T variant="muted" style={{ textAlign: 'center' }}>{CHART_DIRECTION_HINT}</T> : null}
    </View>
  );
});

const CARE_LINES = new Set(['Samaritans', 'NHS 111', 'Emergency services']);

/** Crisis numbers stay on the card. They are the same helplines as Help. */
function CareLine({ text }: { text: string }) {
  const lines = crisisHelplines([]).filter((item) => CARE_LINES.has(item.title) && item.phone);
  return (
    <View style={{ gap: 4 }}>
      <T>{text}</T>
      {lines.map((item) => {
        const phone = item.phone ?? '';
        const dial = phone.replace(/\s/g, '');
        return (
          <Pressable
            key={item.id}
            accessibilityRole="link"
            accessibilityLabel={`${item.title}, ${phone}`}
            onPress={() => void Linking.openURL(`tel:${dial}`)}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <T style={{ textDecorationLine: 'underline' }}>{`${item.title} ${phone}`}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

function StressActions() {
  const router = useRouter();
  return (
    <View style={{ gap: 4 }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Open Breathe"
        onPress={() => router.push('/breathe' as never)}
        style={{ minHeight: 44, justifyContent: 'center' }}
      >
        <T variant="muted" style={{ textDecorationLine: 'underline' }}>Breathe</T>
      </Pressable>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Open Thumos"
        onPress={() => router.push('/thumos' as never)}
        style={{ minHeight: 44, justifyContent: 'center' }}
      >
        <T variant="muted" style={{ textDecorationLine: 'underline' }}>Thumos</T>
      </Pressable>
    </View>
  );
}

function readingLine(scale: string | null, source: string | null): string | null {
  return activityScaleLine(scale, source);
}

/** The first short sentence, when a chart has no verdict of its own. */
function chartVerdict(guide: ChartGuide | null): string | null {
  if (!guide) return null;
  if (guide.verdict) return guide.verdict;
  if (!guide.outside) return null;
  const first = guide.outside.split(/(?<=\.)\s/)[0]?.trim() ?? '';
  if (!first || first.split(/\s+/).length > 22) return null;
  return first;
}

function lineChartBucket(span: number): ChartBucket {
  return chartBucketForPeriod(span >= 365 ? '12m' : span >= 90 ? '90' : '7');
}

function mostDistance(points: readonly { value: number }[]): string | null {
  const most = points.reduce((max, point) => Math.max(max, point.value), 0);
  if (most <= 0) return null;
  return `Most in one day ${distanceText(most)}`;
}

function chartPeak(points: readonly DailyActivityPoint[], guide: ChartGuide | null | undefined): number {
  const marks: number[] = [];
  if (guide?.dailyTypical) marks.push(guide.dailyTypical.high);
  if (guide?.target) marks.push(guide.target.value);
  if (guide?.ownAverage) marks.push(guide.ownAverage.value);
  return chartScalePeak(points, marks);
}

function MinuteTypeChart({
  title,
  points,
  span,
  selected,
  emptyLine,
  guide,
  framed = false,
  rangeBars = false,
  source = 'garmin',
  onSelect,
}: {
  title: string;
  points: readonly DailyActivityPoint[];
  span: number;
  selected: string | null;
  emptyLine: string;
  guide: ChartGuide;
  framed?: boolean;
  /** One bar per day for the workout-history range, instead of a single day. */
  rangeBars?: boolean;
  source?: CardSource | null;
  onSelect: (day: string) => void;
}) {
  const hasReading = points.some((point) => point.source != null);
  return (
    <ActivityBars
      framed={framed}
      title={title}
      points={points}
      span={span}
      unit="min"
      selected={selected}
      source={source}
      rangeBars={rangeBars}
      garminNote={null}
      note={MINUTE_TYPE_CAPTION}
      guide={guide}
      lead={hasReading ? null : emptyLine}
      onSelect={onSelect}
    />
  );
}

/** A calm empty box in place of the bars: no range band, no guide lines, no selected-day outline. */
function EmptyChart({ source }: { source: CardSource }) {
  const theme = useAppTheme();
  const line = emptyReadingsLine(source);
  return (
    <View
      accessibilityLabel={line}
      style={{
        alignSelf: 'stretch',
        minHeight: 56,
        borderRadius: 8,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: theme.colors.line,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 12,
        paddingVertical: 10,
      }}
    >
      <T variant="muted">{line}</T>
    </View>
  );
}

function ActivityBars({
  title,
  points,
  span,
  unit,
  selected,
  source,
  garminNote,
  scale,
  format,
  guide = null,
  framed = true,
  lead = null,
  cumulative = true,
  rangeBars = false,
  emptySteps = null,
  emptyGarminLink = false,
  caption = null,
  divider = false,
  meaningLines = null,
  figure = null,
  note = null,
  aboutTitle = null,
  rangeBar = null,
  onSelect,
}: {
  title: string;
  points: readonly DailyActivityPoint[];
  span: number;
  unit: string;
  selected: string | null;
  /** Known source when the window is empty, or when every day is from one place. */
  source?: CardSource | null;
  garminNote: string | null;
  scale?: string | null;
  format?: (point: DailyActivityPoint) => string;
  guide?: ChartGuide | null;
  /** A running total uses "Today so far" on an open Day. A rate uses "Today". */
  cumulative?: boolean;
  /** False inside a card that already has the mint edge. */
  framed?: boolean;
  /** One sentence kept on the card when the chart has no readings. */
  lead?: string | null;
  /** Draw the workout-history range: one slim bar per day, no companion line. */
  rangeBars?: boolean;
  /** What to do to get readings. Shown on the card face only when the chart is empty. */
  emptySteps?: readonly string[] | null;
  /** Offer an Open Garmin Connect link under the empty steps. */
  emptyGarminLink?: boolean;
  /** One short line on the card face under the title, e.g. the latest reading and how far back the chart looks. */
  caption?: string | null;
  /** The current figure, shown above the chart. */
  figure?: string | null;
  /** One sentence under the figure. Folded into `aboutTitle` when that control is set. */
  note?: string | null;
  /**
   * Folds `note` and `caption` behind this control.
   * The title, source tags, figure, chart, and summary line stay on the card.
   */
  aboutTitle?: string | null;
  /** Thin line above the title, for a chart that is not in its own card. */
  divider?: boolean;
  /** Plain lines that lead "What this data means". They carry their own caveat, so the generic one is left off. */
  meaningLines?: readonly string[] | null;
  /**
   * Green healthy range, blue target, and a marker, under the chart.
   * Given the card's own daily average so the bar and the summary line agree.
   */
  rangeBar?: ((average: number | null) => HealthRangeBar | null) | null;
  onSelect: (day: string) => void;
}) {
  const theme = useAppTheme();
  const icon = activityTitleIcon(title);
  const accent = chartAccent(title, theme.scheme);
  const most = chartPeak(points, guide);
  const today = londonToday();
  const cardSource = resolvedCardSource(source, points);
  const distanceSummary = title === 'Distance' ? weekDistanceSummary(points, today, new Date()) : null;
  const scaleLine = span === 1
    ? rangeScaleLine({
      points,
      unit,
      days: 1,
      cumulative,
      today,
      textFor: format ? (value) => format({ day: points[0]?.day ?? '', value, source: null, empty: false, label: '' }) : undefined,
    })
    : (scale === undefined ? mostInOneDay(points, unit) : scale);
  const band = guide?.dailyTypical ?? null;
  const target = guide?.target?.value ?? null;
  const own = guide?.ownAverage?.value ?? null;
  const explanation = [...new Set([guide?.legend, guide?.about].map((line) => line?.trim()).filter((line): line is string => Boolean(line)))].filter((line) => !lead || line !== lead.trim());

  function guideLine(value: number) {
    return {
      position: 'absolute' as const,
      left: 0,
      right: 0,
      bottom: (Math.min(value, most) / most) * BAR_HEIGHT,
      height: 1,
      backgroundColor: theme.colors.muted,
    };
  }
  const hasBars = points.some((point) => point.source != null && point.empty !== true);
  const showLine = !rangeBars && span > 1 && points.some((point) => point.value > 0);
  const lineBucket = lineChartBucket(span);
  /**
   * A sparse metric over a long span (VO2 max, fitness age, blood pressure, body composition)
   * would draw a strip of hairlines under its line chart. The line chart already shows every reading.
   */
  const sparse = sparseLineOnly(points, span, showLine);
  const drawBars = hasBars && !sparse;
  const chip = guide?.rating && !guide.rating.pending ? guide.rating.label : null;
  const bandLow = band ? Math.max(0, Math.min(band.low, band.high)) : 0;
  const bandTop = band ? Math.min(Math.max(band.high, bandLow), most) : 0;
  const bandBottom = band ? Math.min(bandLow, bandTop) : 0;
  const axis = activityBarAxis(points.map((point) => point.day));
  const dividers = new Set(axis.dividers);
  const chosenPoint = points.find((point) => point.day === selected) ?? null;
  const finished = activityFullDayStats(points, today, cumulative ? 'zero' : 'skip');
  const averageAmount = finished.average == null
    ? ''
    : (format
      ? format({ day: chosenPoint?.day ?? points[0]?.day ?? '', value: finished.average, source: null, empty: false, label: '' })
      : `${Math.round(finished.average).toLocaleString('en-GB')} ${unit}`.trim());
  const averageLine = activityAverageLine(finished.average, finished.days, averageAmount);
  const range = hasBars || showLine ? rangeBar?.(finished.average) ?? null : null;
  const rangeBlock = range ? <HealthRangeBarView bar={range} /> : null;

  const body = (
    <>
      <ChartSectionHeading icon={icon} divider={divider} source={cardSource}>{title}</ChartSectionHeading>
      {figure ? <T variant="display">{figure}</T> : null}
      {note && !aboutTitle ? <T>{note}</T> : null}
      {caption && !figure && !aboutTitle ? <T variant="muted">{caption}</T> : null}
      {distanceSummary ? <T variant="display">{distanceSummary.total}</T> : null}
      {guide?.warning ? <RestingWarning text={guide.cardCare || 'Contact your GP or NHS 111.'} /> : null}
      {showLine ? (
        <ReadingChart
          points={points.filter((point) => point.value > 0 && point.empty !== true).map((point) => ({ day: point.day, value: point.value }))}
          start={points[0]?.day ?? today}
          end={points[points.length - 1]?.day ?? today}
          unit={unit}
          aggregate="mean"
          bucket={lineBucket}
          accessibilityLabel={`${title} chart`}
          accent={accent ?? undefined}
          meaning="none"
          onSelectDay={onSelect}
        />
      ) : null}
      {caption && figure && !aboutTitle ? <T variant="muted">{caption}</T> : null}
      {aboutTitle ? rangeBlock : null}
      {aboutTitle && (note || caption) ? (
        <MoreInfo title={aboutTitle} about={aboutTitle}>
          {note ? <T>{note}</T> : null}
          {caption ? <T variant="muted">{caption}</T> : null}
        </MoreInfo>
      ) : null}
      {drawBars ? (
        <View style={{ alignSelf: 'stretch', paddingHorizontal: 2, gap: 2 }}>
          {span <= 7 ? (
            <View style={{ flexDirection: 'row', gap: span > 14 ? 1 : 4 }}>
              {points.map((point) => {
                const missing = point.empty || (point.value === 0 && point.source == null);
                const showValue = !missing && (point.value > 0 || point.source != null);
                return (
                  <View key={point.day} style={{ flex: 1, minHeight: 12, alignItems: 'center' }}>
                    {showValue ? (
                      <T numberOfLines={1} style={{ fontSize: 10, lineHeight: 12, textAlign: 'center' }}>{format ? format(point) : `${point.value} ${unit}`}</T>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}
          <View style={{ height: BAR_HEIGHT, position: 'relative' }}>
            {band && bandTop > bandBottom ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  zIndex: 0,
                  left: 0,
                  right: 0,
                  bottom: (bandBottom / most) * BAR_HEIGHT,
                  height: Math.max(2, ((bandTop - bandBottom) / most) * BAR_HEIGHT),
                  backgroundColor: goodZoneBand(theme.scheme),
                }}
              />
            ) : null}
            {dividers.size > 0 ? points.map((point, index) => (
              dividers.has(index) ? (
                <View
                  key={`tick-${point.day}`}
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    zIndex: 1,
                    top: 0,
                    bottom: 0,
                    width: 1,
                    left: `${((index + 0.5) / points.length) * 100}%`,
                    backgroundColor: theme.colors.line,
                  }}
                />
              ) : null
            )) : null}
            {own != null ? <View pointerEvents="none" style={{ ...guideLine(own), zIndex: 1 }} /> : null}
            {target != null ? <View pointerEvents="none" style={{ ...guideLine(target), zIndex: 1 }} /> : null}
            <View style={{ zIndex: 2, flexDirection: 'row', alignItems: 'flex-end', height: BAR_HEIGHT, gap: span > 14 ? 1 : 4 }}>
              {points.map((point) => {
                const chosen = point.day === selected;
                const missing = point.empty || (point.value === 0 && point.source == null);
                return (
                  <Pressable
                    key={point.day}
                    accessibilityRole="button"
                    accessibilityLabel={`${point.day === today ? 'Today so far. ' : ''}${point.label}. Select this day.`}
                    accessibilityState={{ selected: chosen }}
                    onPress={() => onSelect(point.day)}
                    style={{ flex: 1, height: BAR_HEIGHT, justifyContent: 'flex-end' }}
                  >
                    <View
                      style={{
                        height: BAR_HEIGHT,
                        alignSelf: 'stretch',
                        justifyContent: 'flex-end',
                        marginHorizontal: 1,
                        borderWidth: chosen ? 1 : 0,
                        borderColor: theme.colors.ink,
                        backgroundColor: chosen ? theme.colors.emphasisSoft : 'transparent',
                      }}
                    >
                      {missing ? null : point.value === 0 ? (
                        <View style={{ height: 2, alignSelf: rangeBars ? 'center' : 'stretch', width: rangeBars ? '70%' : '100%', maxWidth: rangeBars ? 16 : undefined, backgroundColor: theme.colors.ink }} />
                      ) : (
                        <View style={{ height: Math.max(2, Math.min(BAR_HEIGHT, (point.value / most) * BAR_HEIGHT)), alignSelf: rangeBars ? 'center' : 'stretch', width: rangeBars ? '70%' : '100%', maxWidth: rangeBars ? 16 : undefined, backgroundColor: accent ?? (point.day === today ? theme.colors.line : theme.colors.ink), opacity: accent && viewedDayHeading(point.day, today) === 'Today so far' ? 0.35 : point.day === today ? 0.55 : 1 }} />
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={{ height: 14, position: 'relative' }}>
            {span <= 7 ? points.map((point, index) => (
              <View key={point.day} style={{ position: 'absolute', left: `${(index / points.length) * 100}%`, width: `${100 / points.length}%`, alignItems: 'center' }}>
                <T numberOfLines={1} style={{ fontSize: 9, lineHeight: 12, textAlign: 'center', color: point.day === selected ? theme.colors.ink : theme.colors.muted }}>{axis.labels[index] ?? ''}</T>
              </View>
            )) : axis.labels.map((label, index) => {
              if (!label) return null;
              const nearStart = index <= 1;
              const nearEnd = index >= points.length - 2;
              const width = Math.max(18, label.length * 6 + 4);
              return (
                <T
                  key={points[index]?.day ?? index}
                  numberOfLines={1}
                  style={{
                    position: 'absolute',
                    top: 0,
                    width,
                    fontSize: 9,
                    lineHeight: 12,
                    textAlign: nearStart ? 'left' : nearEnd ? 'right' : 'center',
                    color: points[index]?.day === selected ? theme.colors.ink : theme.colors.muted,
                    left: nearEnd ? undefined : nearStart ? `${(index / points.length) * 100}%` : `${((index + 0.5) / points.length) * 100}%`,
                    right: nearEnd ? `${((points.length - 1 - index) / points.length) * 100}%` : undefined,
                    marginLeft: nearStart || nearEnd ? 0 : -width / 2,
                  }}
                >
                  {label}
                </T>
              );
            })}
          </View>
        </View>
      ) : sparse ? null : (
        <EmptyChart source={cardSource} />
      )}
      {!hasBars && emptySteps && emptySteps.length > 0 ? <GetReadingsSteps steps={emptySteps} garmin={emptyGarminLink} /> : null}
      {hasBars && rangeBars && chosenPoint ? <T>{chosenPoint.label}</T> : null}
      {hasBars && rangeBars ? <T variant="muted">{averageLine}</T> : null}
      {aboutTitle ? null : rangeBlock}
      {hasBars && chip ? <RatingChip label={chip} /> : null}
      <DataMeaning about={title}>
        {(meaningLines ?? []).map((line) => <T key={line.slice(0, 48)}>{line}</T>)}
        {showLine ? <ChartMeaningCopy bucket={lineBucket} aggregate="mean" /> : null}
        {distanceSummary?.average ? <T variant="muted">{distanceSummary.average}</T> : null}
        {distanceSummary ? <T>{distanceSummary.line}</T> : null}
        {readingLine(scaleLine, footnoteWithoutAttribution(garminNote)) ? <T variant="muted">{readingLine(scaleLine, footnoteWithoutAttribution(garminNote))}</T> : null}
        {guide?.target?.label ? <T variant="muted">{guide.target.label}</T> : null}
        {guide?.ownAverage?.label ? <T variant="muted">{guide.ownAverage.label}</T> : null}
        {lead ? <T>{lead}</T> : null}
        {chartVerdict(guide) ? <T>{chartVerdict(guide)}</T> : null}
        <MetricRatingLines rating={guide?.rating} />
        {meaningLines && meaningLines.length > 0 ? null : <T variant="muted">Not medical advice. Not a diagnosis.</T>}
        {(guide?.sections ?? []).map((section) => (
          <View key={section.heading} style={{ gap: 4 }}>
            <T variant="label">{section.heading}</T>
            <T variant="muted">{section.body}</T>
          </View>
        ))}
        {explanation.map((line) => <T key={line.slice(0, 48)} variant="muted">{line}</T>)}
        {guide?.outside && guide.outside !== chartVerdict(guide) ? <T variant="muted">{guide.outside}</T> : null}
        {guide?.care ? <CareLine text={guide.care} /> : null}
        {title === 'Average stress' ? <StressActions /> : null}
      </DataMeaning>
    </>
  );
  if (!framed) return <View style={{ gap: 8 }}>{body}</View>;
  return <Card>{body}</Card>;
}


