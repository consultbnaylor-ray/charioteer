import { useMemo, type ReactNode } from 'react';
import { View } from 'react-native';

import { loggedNutritionChart, loggingChart, overviewLineChart } from '@/domain/chartSeries';
import type { ChartBar } from '@/domain/distance';
import type { FoodLog, NutritionGoal, TodayRing, TrendDay } from '@/domain/nutrition';
import {
  eatingInsights,
  fatBalance,
  foodItemsInSpan,
  loggingCaption,
  loggingDots,
  macroSplit,
  nutritionTrendDays,
  processedFoodHeading,
  processedFoodNotes,
  sumItems,
  todayRing,
  trendCaption,
  waterProgress,
  weightTrendLine,
} from '@/domain/nutrition';
import { CHART_DIRECTION_HINT, chartBucketForPeriod, chartPlot } from '@/domain/readingChart';
import { formatReadingSpan, readingSpan } from '@/domain/readingSpan';
import type { StatsTone } from '@/domain/statsOverview';
import { chartFigureLabel, completedDayStats, londonToday, NUTRITION_CHART_PERIODS, paceJudgement, periodDayCount, periodHeading, periodPhrase, proteinPace, rollingWindow, type StatPeriod } from '@/domain/statWindow';
import { useStatPeriod } from '@/health/useStatPeriod';
import { ChartSectionHeading } from '@/ui/ChartSectionHeading';
import { CompareBars, ProgressRing } from '@/ui/DistanceCharts';
import { ProcessedFoodList } from '@/ui/ProcessedFoodList';
import { MoreInfo } from '@/ui/MoreInfo';
import { ReadingChart } from '@/ui/ReadingChart';
import { ScrollTarget } from '@/ui/ScrollTarget';
import { chartAccent, statsToneColors } from '@/ui/statsPalette';
import { StatPeriodToggle } from '@/ui/StatPeriodToggle';
import { useAppTheme } from '@/ui/theme';
import { Card, T } from '@/ui/ui';

/**
 * Nutrition charts use react-native-svg, the same drawing library as Health.
 * Figures come from the meals already on screen, so nothing is fetched.
 * Colour comes from the stats palette, with a word beside it.
 */
export function NutritionBoard({
  logs,
  today,
  kcalTarget,
  proteinTarget,
  checkIns,
  qualitySwitch,
  progressSwitch,
}: {
  logs: readonly FoodLog[];
  today: string;
  kcalTarget: number | null;
  proteinTarget: number | null;
  checkIns: readonly { createdAt: string; mood: number; sleepHours: number }[];
  qualitySwitch?: ReactNode;
  progressSwitch?: ReactNode;
}) {
  const theme = useAppTheme();
  const [period] = useStatPeriod();
  const span = periodDayCount(period);
  const picture = useMemo(() => {
    const days = nutritionTrendDays(logs, today, span);
    const logged = days.filter((day) => day.logged);
    const loggedComplete = span > 1 ? logged.filter((day) => day.day < today) : logged;
    const averaged = loggedComplete.length > 0 ? loggedComplete : (span === 1 ? logged : []);
    const items = foodItemsInSpan(logs, today, span);
    const proteinDays = averaged.map((day) => day.proteinG).filter((grams) => grams > 0);
    const proteinStats = completedDayStats(averaged.map((day) => ({ day: day.day, value: day.proteinG })), today);
    const proteinAvg = span > 1 ? (proteinStats.average ?? 0) : (proteinDays.length ? proteinDays.reduce((sum, grams) => sum + grams, 0) / proteinDays.length : 0);
    const proteinHits = proteinTarget != null && proteinTarget > 0
      ? proteinDays.filter((grams) => grams >= proteinTarget).length
      : 0;
    const kcalStats = completedDayStats(averaged.map((day) => ({ day: day.day, value: day.kcal })), today);
    const kcalAvg = span > 1 ? (kcalStats.average ?? 0) : (averaged.length ? averaged.reduce((sum, day) => sum + day.kcal, 0) / averaged.length : 0);
    const notes = processedFoodNotes(logs, days.map((day) => day.day));
    const processed = notes.length;
    const whole = items.length - processed;
    const shared = {
      hideCalories: false,
      kcal: kcalAvg,
      kcalTarget,
      proteinG: proteinAvg,
      proteinTarget,
      logged: averaged.length > 0,
    };
    return {
      loggedCount: averaged.length,
      proteinDays: proteinDays.length,
      proteinHits,
      proteinAvg,
      kcal: todayRing({ ...shared, hideCalories: false }),
      protein: todayRing({ ...shared, hideCalories: true }),
      macros: macroSplit(items),
      fats: fatBalance(items),
      quality: items.length === 0 ? null : {
        heading: processedFoodHeading(whole, processed),
        period: periodHeading(period),
        meaning: processed === 0 ? 'On track' : processed === 1 ? '1 item looks highly processed' : `${processed} items look highly processed`,
        notes,
        max: Math.max(whole, processed, 1),
        caption: `Whole ${whole}, processed ${processed}.`,
        bars: [
          { key: 'whole', label: `Whole ${whole}`, value: whole, tone: whole > 0 ? 'good' : 'empty' },
          { key: 'processed', label: `Processed ${processed}`, value: processed, tone: processed > 0 ? 'watch' : 'info' },
        ] satisfies ChartBar[],
      },
      dots: loggingChart(loggingDots(logs, today)),
      dotsCaption: loggingCaption(logs, today),
      insights: eatingInsights(logs, checkIns),
    };
  }, [logs, today, kcalTarget, proteinTarget, checkIns, span, period]);
  const trend = useMemo(() => {
    const days = nutritionTrendDays(logs, today, span);
    return { days, caption: trendCaption(days, { hideCalories: false, span }) };
  }, [logs, today, span]);
  const loggedDays = trend.days.some((day) => day.logged);

  return (
    <>
      <Card>
        <StatPeriodToggle periods={NUTRITION_CHART_PERIODS} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-around' }}>
          {picture.kcal ? (
            <RingFigure
              label={chartFigureLabel('Calories', period)}
              ring={picture.kcal}
              mark={energyMark(picture.kcal, period, picture.loggedCount)}
              period={period}
            />
          ) : null}
          <RingFigure
            label={chartFigureLabel('Protein', period)}
            ring={alignProteinCentre(picture.protein, picture.proteinAvg)}
            mark={proteinMark(picture.protein, period, picture.proteinDays, picture.proteinAvg, picture.proteinHits)}
            period={period}
          />
        </View>
        <ChartSectionHeading divider>Protein, carbohydrate and fat</ChartSectionHeading>
        <MacroBars slices={picture.macros.slices} caption={picture.macros.caption} />
        <ChartSectionHeading divider>Fats</ChartSectionHeading>
        <FatBar unsaturated={picture.fats.unsaturated} other={picture.fats.other} caption={picture.fats.line} />
        {picture.quality ? (
          <ScrollTarget id="quality">
            <ChartSectionHeading divider>Food quality</ChartSectionHeading>
            <T style={{ fontFamily: theme.font.bodyStrong }}>{picture.quality.heading}</T>
            <T variant="muted">{picture.quality.period}</T>
            <View accessibilityLabel={picture.quality.caption}>
              <CompareBars layout="row" max={picture.quality.max} bars={picture.quality.bars} />
            </View>
            <T>{picture.quality.meaning}</T>
            <ProcessedFoodList notes={picture.quality.notes} cue="more" title="About processed food" />
          </ScrollTarget>
        ) : null}
        {qualitySwitch}
      </Card>

      <Card>
        <T variant="label">{periodHeading(period)}</T>
        {loggedDays ? (
          <>
            <LoggedSeries title="Calories" today={today} period={period} days={trend.days} pick={(day) => day.kcal} target={kcalTarget} unit="kcal" />
            <LoggedSeries title="Protein" today={today} period={period} days={trend.days} pick={(day) => day.proteinG} target={proteinTarget} unit="g" />
            <T variant="muted">{trend.caption}</T>
          </>
        ) : (
          <T variant="muted">{trend.caption}</T>
        )}
        <ChartSectionHeading divider>Logging</ChartSectionHeading>
        <LoggingCalendar dots={picture.dots} caption={picture.dotsCaption} />
        {progressSwitch}
      </Card>

      {picture.insights.length ? (
        <Card>
          <T variant="label">Alongside check-ins</T>
          {picture.insights.map((insight) => (
            <InsightCard key={insight.id} insight={insight} />
          ))}
        </Card>
      ) : null}
    </>
  );
}

function alignProteinCentre(ring: TodayRing, average: number): TodayRing {
  if (average <= 0) return ring;
  return { ...ring, centre: String(Math.round(average)), value: average };
}

type RingMark = { tone: StatsTone; signal?: string; monochrome?: boolean };

function energyMark(ring: TodayRing, period: StatPeriod, loggedDays: number): RingMark {
  if (ring.value <= 0 || ring.target == null) return { tone: 'info' };
  if (ring.value > ring.target) return { tone: 'watch' };
  const met = ring.value >= ring.target * 0.85;
  const pace = paceJudgement({ period, loggedDays, now: new Date(), met, behind: 'Watch' });
  if (pace.neutral) return { tone: 'info', signal: pace.word, monochrome: true };
  return { tone: met ? 'good' : 'info' };
}

function proteinMark(ring: TodayRing, period: StatPeriod, loggedDays: number, average: number, hits: number): RingMark {
  if (ring.value <= 0 || ring.target == null) return { tone: 'info' };
  const pace = proteinPace({
    period,
    loggedDays,
    now: new Date(),
    average,
    target: ring.target,
    hits,
  });
  return { tone: pace.tone, signal: pace.word, monochrome: pace.neutral };
}

function spokenPeriod(ring: TodayRing, period: StatPeriod): string {
  if (period === 'day') return ring.caption;
  return ring.caption.replace(/today/g, periodPhrase(period));
}

function RingFigure({ label, ring, mark, period }: { label: string; ring: TodayRing; mark: RingMark; period: StatPeriod }) {
  const unit = ring.unit === 'g protein' ? 'g' : ring.unit;
  return (
    <View style={{ alignItems: 'center', gap: 4, flexGrow: 1, flexBasis: 140 }}>
      <ChartSectionHeading compact>{label}</ChartSectionHeading>
      <ProgressRing
        centre={ring.centre}
        unit={unit}
        fill={ring.fill}
        overfill={ring.overfill}
        status={ring.status}
        tone={mark.tone}
        signal={mark.signal}
        monochrome={mark.monochrome}
        surface="card"
        size={108}
        mark
        spoken
        caption={spokenPeriod(ring, period)}
      />
    </View>
  );
}

export function WeightTrendChart({
  points,
  goal,
}: {
  points: readonly { day: string; kg: number }[];
  goal: NutritionGoal | null;
}) {
  const theme = useAppTheme();
  const [period] = useStatPeriod();
  const today = londonToday();
  const window = rollingWindow(today, period);
  const inRange = points.filter((point) => point.day >= window.start && point.day <= window.end);
  const caption = weightTrendLine(inRange, goal);
  const readings = overviewLineChart(inRange.map((point) => ({ day: point.day, value: point.kg })));
  const plotted = chartPlot({
    points: readings,
    start: window.start,
    end: window.end,
    bucket: 'day',
    aggregate: 'mean',
  }).points;
  const span = readingSpan(plotted);
  const headlines = span ? formatReadingSpan(span, 'kg', today) : null;
  return (
    <View accessibilityLabel={headlines ? `${headlines.latest}. ${headlines.lowest}. ${headlines.highest}` : caption} style={{ gap: 8 }}>
      <ReadingChart
        points={readings}
        start={window.start}
        end={window.end}
        unit="kg"
        yTitle="kg"
        aggregate="mean"
        bucket="day"
        accent={chartAccent('Weight', theme.scheme) ?? undefined}
        accessibilityLabel="Weight chart"
        meaning="none"
        markExtremes
        hideSummary
        spanWindow
        today={today}
      />
      {headlines ? (
        <View style={{ gap: 2 }}>
          <T style={{ fontFamily: theme.font.bodyStrong }}>{headlines.latest}</T>
          <T style={{ fontFamily: theme.font.bodyStrong }}>{headlines.lowest}</T>
          <T style={{ fontFamily: theme.font.bodyStrong }}>{headlines.highest}</T>
        </View>
      ) : null}
      {caption.trim() ? (
        <MoreInfo about="weight chart" title="What this means">
          <T variant="muted">{caption}</T>
          <T variant="muted">{CHART_DIRECTION_HINT}</T>
        </MoreInfo>
      ) : null}
    </View>
  );
}

export function WaterMeter({ ml }: { ml: number }) {
  const water = waterProgress(ml);
  const tone: StatsTone = water.ml >= water.mark ? 'good' : 'info';
  return (
    <ProgressRing
      centre={water.ml.toLocaleString('en-GB')}
      unit="ml"
      fill={water.fill}
      status={water.status}
      tone={tone}
      surface="card"
      mark
      spoken
      caption={water.caption}
    />
  );
}

function MacroBars({
  slices,
  caption,
}: {
  slices: { id: 'protein' | 'carbs' | 'fat'; label: string; grams: number; share: number }[];
  caption: string;
}) {
  if (slices.length === 0) return <T variant="muted">{caption}</T>;
  const max = Math.max(...slices.map((slice) => slice.grams), 1);
  return (
    <View accessibilityLabel={caption} style={{ gap: 8 }}>
      <CompareBars
        layout="row"
        max={max}
        bars={slices.map((slice) => ({
          key: slice.id,
          label: `${slice.label} ${slice.grams} g`,
          value: slice.grams,
          tone: 'info',
        }))}
      />
      <T variant="muted">{caption}</T>
    </View>
  );
}

function FatBar({ unsaturated, other, caption }: { unsaturated: number; other: number; caption: string }) {
  const theme = useAppTheme();
  const colors = statsToneColors(theme.scheme);
  const total = unsaturated + other;
  const share = total > 0 ? unsaturated / total : 0;
  return (
    <View accessibilityLabel={caption} style={{ gap: 8 }}>
      <View style={{ height: 16, borderRadius: 8, backgroundColor: theme.colors.line, overflow: 'hidden', flexDirection: 'row' }}>
        {total > 0 ? (
          <>
            <View style={{ width: `${Math.round(share * 100)}%`, backgroundColor: colors.good.ink }} />
            <View style={{ width: `${100 - Math.round(share * 100)}%`, backgroundColor: colors.watch.ink }} />
          </>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <T style={{ fontSize: 13 * theme.scale, lineHeight: 18 * theme.scale }}>Unsaturated</T>
        <T style={{ fontSize: 13 * theme.scale, lineHeight: 18 * theme.scale }}>Saturated and trans</T>
      </View>
      <T variant="muted">{caption}</T>
    </View>
  );
}

function LoggedSeries({
  title,
  today,
  period,
  days,
  pick,
  target,
  unit,
}: {
  title: string;
  today: string;
  period: StatPeriod;
  days: readonly TrendDay[];
  pick: (day: TrendDay) => number;
  target: number | null;
  unit: string;
}) {
  const theme = useAppTheme();
  const window = rollingWindow(today, period);
  const points = loggedNutritionChart(days, pick);
  return (
    <View accessibilityLabel={`${title} chart`} style={{ gap: 8 }}>
      <ChartSectionHeading divider>{title}</ChartSectionHeading>
      <ReadingChart
        points={points}
        start={window.start}
        end={window.end}
        unit={unit}
        aggregate="mean"
        bucket={chartBucketForPeriod(period)}
        accent={chartAccent(title, theme.scheme) ?? undefined}
        accessibilityLabel={`${title} chart`}
      />
      {target != null && target > 0 ? (
        <T variant="muted">{`Target ${target.toLocaleString('en-GB')} ${unit}.`}</T>
      ) : null}
    </View>
  );
}

function LoggingCalendar({
  dots,
  caption,
}: {
  dots: { day: string; logged: boolean }[];
  caption: string;
}) {
  const theme = useAppTheme();
  const loggedInk = statsToneColors(theme.scheme).info.ink;
  return (
    <View accessibilityLabel={caption} style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {dots.map((dot) => (
          <View key={dot.day} style={{ width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 4 }}>
            <View
              accessibilityLabel={dot.logged ? `${dot.day} logged` : `${dot.day} not logged`}
              style={{
                width: 12,
                height: 12,
                borderRadius: 6,
                backgroundColor: dot.logged ? loggedInk : theme.colors.line,
              }}
            />
          </View>
        ))}
      </View>
      <T variant="muted">{caption}</T>
    </View>
  );
}

function InsightCard({
  insight,
}: {
  insight: { caption: string; leftLabel: string; rightLabel: string; leftSnacks: number; rightSnacks: number };
}) {
  const max = Math.max(insight.leftSnacks, insight.rightSnacks, 1);
  const bar = (value: number) => Math.max(value > 0 ? 6 : 2, Math.round((value / max) * 56));
  return (
    <View accessibilityLabel={insight.caption} style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 16 }}>
        <SnackBar label={insight.leftLabel} value={insight.leftSnacks} height={bar(insight.leftSnacks)} />
        <SnackBar label={insight.rightLabel} value={insight.rightSnacks} height={bar(insight.rightSnacks)} />
      </View>
      <T variant="muted">{insight.caption}</T>
    </View>
  );
}

function SnackBar({ label, value, height }: { label: string; value: number; height: number }) {
  const theme = useAppTheme();
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <T style={{ fontSize: 13 * theme.scale, lineHeight: 18 * theme.scale }}>{label}</T>
      <View style={{ height, backgroundColor: statsToneColors(theme.scheme).info.ink, borderRadius: 2 }} />
      <T variant="muted">{value === 1 ? '1 snack' : `${value} snacks`}</T>
    </View>
  );
}

