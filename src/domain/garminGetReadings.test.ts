import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  BLOOD_PRESSURE_EMPTY_LINE,
  GARMIN_CARD_CATALOGUE,
  garminPlaceholderCharts,
  type GarminChartInput,
} from '@/domain/garminCharts';
import { GARMIN_GET_READINGS, GET_READINGS_HEADING, OPEN_GARMIN_CONNECT, garminGetReadingSteps } from '@/domain/garminGetReadings';

const end = '2026-11-29';

function emptyInput(): GarminChartInput {
  return {
    endDay: end,
    period: '7',
    dailies: [{ calendarDate: end }],
    sleep: [],
    respiration: [],
    pulseOx: [],
    hrv: [],
  } as unknown as GarminChartInput;
}

describe('what to do when a Garmin card has no readings', () => {
  it('has short, actionable steps for every More Garmin Stats card', () => {
    for (const spec of GARMIN_CARD_CATALOGUE) {
      const steps = garminGetReadingSteps(spec.id);
      expect(steps.length, spec.id).toBeGreaterThan(0);
      for (const step of steps) {
        expect(step.trim(), spec.id).toBe(step);
        expect(step.endsWith('.'), `${spec.id}: ${step}`).toBe(true);
        expect(step.split(/\s+/).length, `${spec.id}: ${step}`).toBeLessThanOrEqual(26);
      }
      expect(new Set(steps).size, spec.id).toBe(steps.length);
    }
    expect(garminGetReadingSteps('hrv').length).toBeGreaterThan(0);
    expect(garminGetReadingSteps('not_a_card')).toEqual([]);
  });

  it('only points at sources IronFire actually reads for these cards', () => {
    const skin = garminGetReadingSteps('skin_temp').join(' ');
    expect(skin).toMatch(/Venu 3|fēnix 8|Forerunner 570/);
    expect(skin).toContain('vívoactive watches cannot');
    expect(skin).toContain('does not read Apple Watch temperature');
    const pressure = garminGetReadingSteps('blood_pressure').join(' ');
    expect(pressure).toContain('Index BPM');
    expect(pressure).toContain('Garmin Connect');
    expect(pressure).toContain('Garmin watches do not measure blood pressure');
    expect(pressure).toContain('does not read blood pressure from Apple Health');
    for (const [id, steps] of Object.entries(GARMIN_GET_READINGS)) {
      const text = steps.join(' ');
      if (!text.includes('Apple')) continue;
      expect(text, id).toMatch(/does not read/);
    }
    expect(readFileSync('src/domain/healthVisibility.ts', 'utf8')).not.toMatch(/BloodPressure|BodyTemperature|WristTemperature/);
  });

  it('shows one empty blood pressure card instead of two duplicate boxes', () => {
    const charts = garminPlaceholderCharts(emptyInput(), new Set());
    const ids = charts.map((chart) => chart.id);
    expect(ids).toContain('blood_pressure');
    expect(ids).not.toContain('diastolic');
    const pressure = charts.find((chart) => chart.id === 'blood_pressure');
    expect(pressure?.title).toBe('Blood pressure');
    expect(pressure?.note).toBe(BLOOD_PRESSURE_EMPTY_LINE);
    expect(pressure?.note).toContain('systolic');
    expect(pressure?.note).toContain('diastolic');
    for (const chart of charts) expect(chart.steps, chart.id).toEqual(garminGetReadingSteps(chart.id));
  });

  it('keeps a diastolic placeholder only when systolic is already showing', () => {
    const charts = garminPlaceholderCharts(emptyInput(), new Set(['blood_pressure']));
    expect(charts.map((chart) => chart.id)).toContain('diastolic');
    expect(charts.find((chart) => chart.id === 'diastolic')?.note).not.toBe(BLOOD_PRESSURE_EMPTY_LINE);
  });

  it('draws a tidy empty chart with the steps, and no band, guide lines or selected-day box', () => {
    const screen = readFileSync('src/ui/DailyActivity.tsx', 'utf8');
    const bars = screen.slice(screen.indexOf('function ActivityBars'));
    expect(screen).toContain('function EmptyChart');
    expect(bars).toContain('{drawBars ? (');
    expect(bars).toContain('<EmptyChart source={cardSource} />');
    expect(bars).toContain('<GetReadingsSteps steps={emptySteps} garmin={emptyGarminLink} />');
    expect(bars).not.toContain('<T>{NO_READINGS_YET}</T>');
    const emptyBranch = bars.slice(bars.indexOf(') : sparse ? null : (\n        <EmptyChart source={cardSource} />'), bars.indexOf('<GetReadingsSteps'));
    expect(emptyBranch).not.toContain('goodZoneBand');
    expect(emptyBranch).not.toContain('borderColor: theme.colors.ink');
    const band = bars.indexOf('goodZoneBand(theme.scheme)');
    expect(band).toBeGreaterThan(bars.indexOf('{drawBars ? ('));
    expect(band).toBeLessThan(bars.indexOf('<EmptyChart source={cardSource} />'));
    expect(bars).toContain('{hasBars && chip ? <RatingChip label={chip} /> : null}');
    expect(screen).toContain('emptySteps={chart.steps ?? garminGetReadingSteps(chart.id)}');
    expect(screen).toContain('emptySteps={chart.steps ?? garminGetReadingSteps(chart.id)}');
    expect(screen).not.toContain("emptySteps={garminGetReadingSteps('hrv')}");
    const steps = readFileSync('src/ui/GetReadingsSteps.tsx', 'utf8');
    expect(steps).toContain('<MoreInfo title={GET_READINGS_HEADING} about={GET_READINGS_HEADING}>');
    expect(steps).not.toContain('<T variant="label">{GET_READINGS_HEADING}</T>');
    expect(steps).not.toContain('open=');
    const panel = steps.slice(steps.indexOf('<MoreInfo title={GET_READINGS_HEADING}'), steps.indexOf('</MoreInfo>'));
    expect(panel).toContain('{`${index + 1}.`}');
    expect(panel).toContain('{step}');
    expect(panel).toContain('OPEN_GARMIN_CONNECT');
    expect(panel.indexOf('steps.map')).toBeLessThan(panel.indexOf('OPEN_GARMIN_CONNECT'));
    expect(steps).toContain('Linking.canOpenURL');
    expect(GET_READINGS_HEADING).toBe('To get readings');
    expect(OPEN_GARMIN_CONNECT).toBe('Open Garmin Connect™');
    const info = readFileSync('src/ui/MoreInfo.tsx', 'utf8');
    expect(info).toContain('const [localOpen, setLocalOpen] = useState(false)');
    expect(info).toContain('const expanded = open ?? localOpen');
    expect(info).toContain('accessibilityRole="button"');
    expect(info).toContain('accessibilityState={{ expanded }}');
    expect(bars.indexOf('<ChartSectionHeading')).toBeLessThan(bars.indexOf('<EmptyChart source={cardSource} />'));
    expect(bars.indexOf('<EmptyChart source={cardSource} />')).toBeLessThan(bars.indexOf('<GetReadingsSteps'));
  });
});
