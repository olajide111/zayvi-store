import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {
  analyseTrend,
  backtestForecast,
  detectSeasonality,
  errorMetrics,
  forecastDemand,
  studentTTwoSidedPValue,
  type WeeklyPoint,
} from '../lib/discovery';

// Deterministic pseudo-random noise so the tests are repeatable.
function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
function normal(random: () => number) {
  const u = Math.max(random(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}
const weeks = (values: number[]): WeeklyPoint[] =>
  values.map((value, index) => ({weekStart: new Date(Date.UTC(2025, 0, 6) + index * 7 * 864e5).toISOString().slice(0, 10), value}));

function seasonalSeries(): number[] {
  const random = rng(42);
  return Array.from({length: 78}, (_, t) => Math.max(0, 100 + 0.8 * t + 25 * Math.sin((2 * Math.PI * t) / 13) + 3 * normal(random)));
}
function randomWalk(seed: number): number[] {
  const random = rng(seed);
  let level = 200;
  return Array.from({length: 60}, () => (level = Math.max(0, level + 10 * normal(random))));
}

test('Student t p-values match known values', () => {
  assert.ok(Math.abs(studentTTwoSidedPValue(2.228, 10) - 0.05) < 0.001);
  assert.ok(Math.abs(studentTTwoSidedPValue(0, 10) - 1) < 1e-9);
});

test('trend slope reports direction only when significant', () => {
  const rising = analyseTrend(Array.from({length: 20}, (_, i) => 50 + 2 * i + (i % 3)));
  assert.equal(rising.direction, 'rising');
  assert.ok(rising.significant && (rising.pValue as number) < 0.001);
  const flat = analyseTrend(Array.from({length: 30}, (_, i) => 50 + (i % 2 ? 2 : -2)));
  assert.equal(flat.direction, 'flat');
  assert.equal(flat.significant, false);
  const short = analyseTrend([1, 2, 3]);
  assert.equal(short.direction, 'insufficient_data');
  assert.equal(short.slopePerWeek, null);
});

test('seasonality is detected for a 13-week cycle and not for a random walk', () => {
  assert.equal(detectSeasonality(seasonalSeries()).period, 13);
  assert.equal(detectSeasonality(randomWalk(1)).period, null);
});

test('Holt-Winters beats the naive baseline on a seasonal, trending series', () => {
  const result = forecastDemand(weeks(seasonalSeries()), {horizon: 4});
  assert.equal(result.method, 'holt_winters_additive');
  assert.equal(result.backtest.betterThanBaseline, true);
  assert.ok((result.backtest.model as {mae: number}).mae < (result.backtest.baseline as {mae: number}).mae);
  assert.equal(result.notBetterThanBaseline, false);
  assert.notEqual(result.confidence, 'low');
  assert.equal(result.points.length, 4);
  assert.equal(result.points[0].weekStart, '2026-07-06');
  for (const point of result.points) {
    assert.ok(point.lower95 <= point.lower80 && point.lower80 <= point.mean && point.mean <= point.upper80 && point.upper80 <= point.upper95);
  }
  // Intervals widen with the horizon.
  const width = (i: number) => result.points[i].upper95 - result.points[i].lower95;
  assert.ok(width(3) > width(0));
});

test('a forecast that does not beat the naive baseline is flagged and capped at low confidence', () => {
  for (const seed of [1, 2, 3]) {
    const result = forecastDemand(weeks(randomWalk(seed)));
    assert.equal(result.backtest.betterThanBaseline, false, `seed ${seed}`);
    assert.equal(result.notBetterThanBaseline, true);
    assert.ok(result.flags.includes('not_better_than_baseline'));
    assert.equal(result.confidence, 'low');
    assert.match(result.confidenceReasons.join(' '), /Not better than baseline/);
  }
});

test('short history falls back to seasonal-naive with low confidence and clear flags', () => {
  const series = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/discovery/weekly-demand-short.json'), 'utf8')) as WeeklyPoint[];
  const result = forecastDemand(series, {horizon: 2});
  assert.equal(result.method, 'seasonal_naive');
  assert.deepEqual(result.flags.filter(flag => flag !== 'intervals_clipped_at_zero'), [
    'model_is_baseline', 'insufficient_history_for_backtest', 'not_better_than_baseline', 'less_than_one_year_of_history',
  ]);
  assert.equal(result.confidence, 'low');
  assert.equal(result.points[0].mean, series[series.length - 1].value);
});

test('series with gaps or bad values are refused, not silently filled', () => {
  const series = weeks([1, 2, 3, 4]);
  assert.throws(() => forecastDemand([series[0], series[2], series[3]]), /Missing weeks must be supplied explicitly/);
  assert.throws(() => forecastDemand(weeks([1, -2, 3])), /invalid value/);
});

test('error metrics and backtest are deterministic', () => {
  const metrics = errorMetrics([10, 20, 0], [12, 18, 1]);
  assert.equal(metrics.mae, 1.6667);
  assert.equal(metrics.mape, 15);
  assert.equal(metrics.evaluatedPoints, 3);
  const series = seasonalSeries();
  assert.deepEqual(backtestForecast(series, 13), backtestForecast(series, 13));
  assert.deepEqual(forecastDemand(weeks(series)), forecastDemand(weeks(series)));
});
