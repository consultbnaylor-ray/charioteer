import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { sourceLabel } from '@/domain/cardSource';
import { selectVo2HealthCard, showMoreGarminVo2Chart, vo2CardFaceNote, vo2CardSource, vo2FigureText } from '@/domain/vo2Card';
import { VO2_GARMIN_PART, VO2_MEASURE_LINE } from '@/domain/vo2Estimate';

const endDay = '2026-11-29';

describe('VO2 max card selection', () => {
  it('shows one card from a fresh Garmin reading, labelled Garmin when Apple Health has none', () => {
    const card = selectVo2HealthCard({
      endDay,
      periodDays: 30,
      garmin: [{ calendarDate: '2026-11-20', vo2Max: 45 }],
      samples: [],
    });
    expect(card.show).toBe(true);
    expect(card.figure).toEqual({ value: 45, day: '2026-11-20', source: 'garmin' });
    expect(card.source).toBe('garmin');
    expect(sourceLabel(card.source!)).toBe('Garmin');
    expect(vo2FigureText(card.figure!.value)).toBe('45 ml/kg/min');
    expect(card.chart.readingCount).toBe(1);
  });

  it('keeps the Garmin figure and labels Garmin and Apple Health separately when both are on the chart', () => {
    const card = selectVo2HealthCard({
      endDay,
      periodDays: 30,
      garmin: [{ calendarDate: '2026-11-20', vo2Max: 45 }],
      samples: [{ kind: 'vo2_max', value: 41.2, recordedOn: '2026-11-01' }],
    });
    expect(card.show).toBe(true);
    expect(card.figure).toEqual({ value: 45, day: '2026-11-20', source: 'garmin' });
    expect(card.source).toBe('both');
    expect(sourceLabel(card.source!)).toBe('Garmin. Apple Health');
  });

  it('falls back to the latest Apple Health reading when Garmin is older than 60 days', () => {
    const card = selectVo2HealthCard({
      endDay,
      periodDays: 7,
      garmin: [{ calendarDate: '2026-08-01', vo2Max: 50 }],
      samples: [{ kind: 'vo2_max', value: 41.4, recordedOn: '2026-11-01' }],
    });
    expect(card.show).toBe(true);
    expect(card.figure).toEqual({ value: 41.4, day: '2026-11-01', source: 'apple' });
    expect(card.source).toBe('apple');
    expect(sourceLabel(card.source!)).toBe('Apple Health');
    expect(vo2FigureText(41.4)).toBe('41.4 ml/kg/min');
  });

  it('hides the card when there is no current reading, including a Garmin reading outside 60 days', () => {
    const empty = selectVo2HealthCard({
      endDay,
      periodDays: 30,
      garmin: [{ calendarDate: '2026-11-20', vo2Max: null }],
      samples: [],
    });
    expect(empty.show).toBe(false);
    expect(empty.figure).toBeNull();
    expect(empty.source).toBeNull();

    const stale = selectVo2HealthCard({
      endDay,
      periodDays: 30,
      garmin: [{ calendarDate: '2026-09-20', vo2Max: 44 }],
      samples: [],
    });
    expect(stale.show).toBe(false);
    expect(stale.chart.readingCount).toBeGreaterThan(0);
    expect(vo2CardSource(null, stale.chart.points)).toBe('garmin');
  });

  it('uses the figure source when that day sits outside the plotted window', () => {
    expect(vo2CardSource({ source: 'apple' }, [])).toBe('apple');
    expect(vo2CardSource(null, [])).toBeNull();
  });
});

describe('More Garmin Stats VO2 chart', () => {
  it('allows the chart in details-only mode only when a reading is in the window', () => {
    expect(showMoreGarminVo2Chart({ detailsOnly: true, readingCount: 3 })).toBe(true);
    expect(showMoreGarminVo2Chart({ detailsOnly: true, readingCount: 0 })).toBe(false);
    expect(showMoreGarminVo2Chart({ detailsOnly: false, readingCount: 3 })).toBe(false);
  });

  it('is wired from Garmin metrics on More Garmin Stats and does not add a second period chart', () => {
    const screen = readFileSync('src/app/(main)/garmin-stats.tsx', 'utf8');
    const charts = readFileSync('src/ui/DailyActivity.tsx', 'utf8');
    expect(screen).toContain('detailsOnly');
    expect(screen).toContain('userMetrics={readings.userMetrics}');
    expect(screen).not.toContain('showVo2Chart={false}');
    expect(charts).toContain('showMoreGarminVo2Chart');
    expect(charts).toContain('showDetailsVo2 && detailsVo2 ? vo2ChartCard(detailsVo2, VO2_GARMIN_PART)');
    expect(charts).toContain("chart.id === 'vo2' && (showDetailsVo2 || !showVo2Chart)");
    const health = readFileSync('src/app/(main)/health.tsx', 'utf8');
    expect(health).toContain('healthVo2Samples={vo2Samples}');
    expect(health).toContain("'vo2_max'");
    expect(charts).toContain('vo2Health?.latest ? vo2ChartCard(vo2Health, vo2CardFaceNote(vo2Card?.source ?? null))');
  });

  it('shows each source sentence once, and does not repeat the Apple sentence on a Garmin card', () => {
    expect(vo2CardFaceNote('apple')).toBe(VO2_MEASURE_LINE);
    expect(vo2CardFaceNote('garmin')).toBe(VO2_GARMIN_PART);
    expect(vo2CardFaceNote('both')).toBe(`${VO2_MEASURE_LINE} ${VO2_GARMIN_PART}`);
    expect(vo2CardFaceNote('garmin')).not.toContain(VO2_MEASURE_LINE);
    expect(vo2CardFaceNote('both').indexOf(VO2_MEASURE_LINE)).toBe(vo2CardFaceNote('both').lastIndexOf(VO2_MEASURE_LINE));
  });

  it('folds the source note and the long caption behind About VO2 max, collapsed', () => {
    const charts = readFileSync('src/ui/DailyActivity.tsx', 'utf8');
    const cardStart = charts.indexOf('function vo2ChartCard');
    const card = charts.slice(cardStart, charts.indexOf('if (detailsOnly)', cardStart));
    expect(card).toContain('aboutTitle="About VO2 max"');
    expect(card).toContain('note={note}');
    expect(card).toContain('caption={chart.caption}');
    expect(card).toContain('source={vo2CardSource(chart.latest, chart.points) ?? \'both\'}');
    expect(charts).toContain('showDetailsVo2 && detailsVo2 ? vo2ChartCard(detailsVo2, VO2_GARMIN_PART)');
    expect(charts).toContain('vo2Health?.latest ? vo2ChartCard(vo2Health, vo2CardFaceNote(vo2Card?.source ?? null))');

    const barsStart = charts.indexOf('function ActivityBars');
    const bars = charts.slice(barsStart, charts.indexOf('if (!framed)', barsStart));
    const heading = bars.indexOf('<ChartSectionHeading icon={icon} divider={divider} source={cardSource}>{title}</ChartSectionHeading>');
    const figure = bars.indexOf('{figure ? <T variant="display">{figure}</T> : null}');
    const chart = bars.indexOf('<ReadingChart');
    const about = bars.indexOf('<MoreInfo title={aboutTitle} about={aboutTitle}>');
    const meaning = bars.indexOf('<DataMeaning about={title}>');
    expect(heading).toBeGreaterThan(-1);
    expect(figure).toBeGreaterThan(heading);
    expect(chart).toBeGreaterThan(figure);
    expect(about).toBeGreaterThan(chart);
    expect(meaning).toBeGreaterThan(about);
    expect(bars.indexOf('{note && !aboutTitle ? <T>{note}</T> : null}')).toBeGreaterThan(heading);
    expect(bars.indexOf('{note && !aboutTitle ? <T>{note}</T> : null}')).toBeLessThan(chart);
    expect(bars).toContain('{caption && figure && !aboutTitle ? <T variant="muted">{caption}</T> : null}');
    expect(bars).toContain('{aboutTitle && (note || caption) ? (');
    const panel = bars.slice(about, bars.indexOf('</MoreInfo>', about));
    expect(panel).toContain('{note ? <T>{note}</T> : null}');
    expect(panel).toContain('{caption ? <T variant="muted">{caption}</T> : null}');
    expect(panel.indexOf('{note ? <T>{note}</T> : null}')).toBeLessThan(panel.indexOf('{caption ? <T variant="muted">{caption}</T> : null}'));
    expect(panel).not.toContain('open=');
    expect(panel).not.toContain('open={true}');

    const info = readFileSync('src/ui/MoreInfo.tsx', 'utf8');
    expect(info).toContain('const [localOpen, setLocalOpen] = useState(false)');
    expect(info).toContain('const expanded = open ?? localOpen');
    expect(info).toContain('accessibilityRole="button"');
    expect(info).toContain('accessibilityState={{ expanded }}');
    expect(readFileSync('src/ui/Vo2EstimateNote.tsx', 'utf8')).toContain('<Button label={VO2_PLAN_LABEL} onPress={onPlan} />');
  });
});
