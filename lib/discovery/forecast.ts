/**
 * Weekly demand trend, seasonality and forecasting. Pure TypeScript, no
 * dependencies, deterministic (no random numbers, no clock reads).
 *
 * - analyseTrend: ordinary least squares slope with a two-sided Student t test.
 * - detectSeasonality: autocorrelation of week-on-week changes at candidate
 *   weekly periods (4, 13, 52 by default).
 * - Forecast methods:
 *     holt_winters_additive  when a seasonal period is found and there are at
 *                            least 2 full seasons + 2 weeks of history;
 *     holt_linear            (Holt-Winters without a seasonal term) when no
 *                            season is found and there are >= 8 weeks;
 *     seasonal_naive         fallback for short series (period 1 = "last value").
 *   Smoothing parameters are picked from a small fixed grid by in-sample
 *   one-step squared error, so results are repeatable.
 * - Prediction intervals (80% and 95%) use the ETS(A,A,A)/(A,A,N) variance
 *   formula with the in-sample one-step residual standard deviation. They
 *   assume roughly normal, uncorrelated errors; treat them as approximate.
 * - backtestForecast: walk-forward evaluation (refit at every origin) with MAE,
 *   MAPE and sMAPE, against a seasonal-naive baseline.
 *
 * Rule: if the model does not beat the naive baseline on backtest MAE, the
 * result is flagged "not_better_than_baseline" and its confidence is capped at
 * "low". Forecast quality depends entirely on real, permitted sales history;
 * fixtures only prove that the code behaves as specified.
 */

import type { ConfidenceLevel } from "./types";
import { parseIsoTimestamp, round } from "./util";

export type WeeklyPoint = { weekStart: string; value: number };

/* ------------------------------------------------------------------ */
/* Statistics helpers                                                  */
/* ------------------------------------------------------------------ */

function mean(values: number[]): number {
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function logGamma(x: number): number {
  // Lanczos approximation (g = 7, n = 9).
  const coefficients = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const shifted = x - 1;
  let sum = coefficients[0];
  for (let index = 1; index < 9; index += 1) sum += coefficients[index] / (shifted + index);
  const t = shifted + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(sum);
}

function betaContinuedFraction(a: number, b: number, x: number): number {
  const tiny = 1e-30;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let result = d;
  for (let m = 1; m <= 200; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    result *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    result *= delta;
    if (Math.abs(delta - 1) < 3e-12) break;
  }
  return result;
}

/** Regularised incomplete beta function I_x(a, b). */
function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2)
    ? (front * betaContinuedFraction(a, b, x)) / a
    : 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
}

/** Two-sided p-value for a Student t statistic. */
export function studentTTwoSidedPValue(t: number, degreesOfFreedom: number): number {
  if (!Number.isFinite(t)) return 0;
  return incompleteBeta(degreesOfFreedom / (degreesOfFreedom + t * t), degreesOfFreedom / 2, 0.5);
}

function linearFit(values: number[]): { slope: number; intercept: number; residuals: number[] } {
  const n = values.length;
  const xMean = (n - 1) / 2;
  const yMean = mean(values);
  let sxy = 0;
  let sxx = 0;
  values.forEach((value, x) => {
    sxy += (x - xMean) * (value - yMean);
    sxx += (x - xMean) ** 2;
  });
  const slope = sxx ? sxy / sxx : 0;
  const intercept = yMean - slope * xMean;
  return { slope, intercept, residuals: values.map((value, x) => value - (intercept + slope * x)) };
}

function formatP(pValue: number): string {
  return pValue < 0.001 ? "p < 0.001" : `p = ${round(pValue, 3)}`;
}

/* ------------------------------------------------------------------ */
/* Trend                                                               */
/* ------------------------------------------------------------------ */

export type TrendResult = {
  points: number;
  direction: "rising" | "falling" | "flat" | "insufficient_data";
  slopePerWeek: number | null;
  /** Slope divided by mean level: weekly growth as a fraction of typical demand. */
  relativeSlopePerWeek: number | null;
  standardError: number | null;
  tStatistic: number | null;
  pValue: number | null;
  significant: boolean;
  significanceLevel: number;
  note: string;
};

export const MINIMUM_TREND_POINTS = 6;

/**
 * OLS trend with a t test on the slope. "flat" means the slope is not
 * statistically different from zero at the chosen level, not that demand is
 * proven stable. Weekly sales are often autocorrelated, which makes this test
 * over-confident; the seasonality check and backtest are the safeguard.
 */
export function analyseTrend(values: number[], significanceLevel = 0.05): TrendResult {
  const base = { points: values.length, significanceLevel };
  if (values.length < MINIMUM_TREND_POINTS) {
    return {
      ...base,
      direction: "insufficient_data",
      slopePerWeek: null,
      relativeSlopePerWeek: null,
      standardError: null,
      tStatistic: null,
      pValue: null,
      significant: false,
      note: `At least ${MINIMUM_TREND_POINTS} weeks are needed to test a trend; ${values.length} supplied.`,
    };
  }
  const n = values.length;
  const { slope, residuals } = linearFit(values);
  const xMean = (n - 1) / 2;
  const sxx = values.reduce((total, _, x) => total + (x - xMean) ** 2, 0);
  const rss = residuals.reduce((total, value) => total + value * value, 0);
  const standardError = Math.sqrt(rss / (n - 2) / sxx);
  const tStatistic = standardError > 0 ? slope / standardError : slope === 0 ? 0 : Infinity * Math.sign(slope);
  const pValue = standardError > 0 ? studentTTwoSidedPValue(tStatistic, n - 2) : slope === 0 ? 1 : 0;
  const significant = pValue < significanceLevel;
  const level = mean(values);
  const direction = !significant ? "flat" : slope > 0 ? "rising" : "falling";
  return {
    ...base,
    direction,
    slopePerWeek: round(slope, 4),
    relativeSlopePerWeek: level > 0 ? round(slope / level, 4) : null,
    standardError: round(standardError, 4),
    tStatistic: Number.isFinite(tStatistic) ? round(tStatistic, 3) : tStatistic,
    pValue: round(pValue, 4),
    significant,
    note: significant
      ? `Demand is ${direction} by about ${round(Math.abs(slope), 2)} units per week (${formatP(pValue)})`
      : `No statistically significant trend at the ${significanceLevel} level (${formatP(pValue)})`,
  };
}

/* ------------------------------------------------------------------ */
/* Seasonality                                                         */
/* ------------------------------------------------------------------ */

export type SeasonalityResult = {
  period: number | null;
  autocorrelation: number | null;
  tested: Array<{ period: number; autocorrelation: number | null; threshold: number }>;
  note: string;
};

export const DEFAULT_SEASONAL_PERIODS = [4, 13, 52];

/**
 * A period is seasonal when the autocorrelation of the week-on-week changes
 * (first differences) at that lag exceeds max(0.3, 2 / sqrt(n)), with at
 * least two full cycles of changes. The strongest qualifying period wins; if a shorter
 * qualifying period divides it exactly, the shorter one is used.
 */
export function detectSeasonality(values: number[], candidatePeriods = DEFAULT_SEASONAL_PERIODS): SeasonalityResult {
  // First differences remove level, linear trend and random-walk drift, which
  // would otherwise make every lag look "seasonal".
  const differences = values.slice(1).map((value, index) => value - values[index]);
  const n = differences.length;
  const centre = n ? mean(differences) : 0;
  const residuals = differences.map((value) => value - centre);
  const variance = residuals.reduce((total, value) => total + value * value, 0);
  const threshold = round(Math.max(0.3, n ? 2 / Math.sqrt(n) : 1), 3);
  const tested = [...candidatePeriods]
    .sort((a, b) => a - b)
    .map((period) => {
      if (period < 2 || n < 2 * period || variance === 0) return { period, autocorrelation: null, threshold };
      let sum = 0;
      for (let index = 0; index + period < n; index += 1) sum += residuals[index] * residuals[index + period];
      return { period, autocorrelation: round(sum / variance, 3), threshold };
    });
  const passing = tested.filter((item) => item.autocorrelation !== null && item.autocorrelation > threshold);
  if (!passing.length) {
    return { period: null, autocorrelation: null, tested, note: "No seasonal pattern was detected in the available history." };
  }
  let best = passing.reduce((winner, item) =>
    (item.autocorrelation as number) > (winner.autocorrelation as number) ? item : winner,
  );
  const divisor = passing.find((item) => item.period < best.period && best.period % item.period === 0);
  if (divisor) best = divisor;
  return {
    period: best.period,
    autocorrelation: best.autocorrelation,
    tested,
    note: `A repeating pattern every ${best.period} weeks was detected (autocorrelation ${best.autocorrelation}).`,
  };
}

/* ------------------------------------------------------------------ */
/* Forecast models                                                     */
/* ------------------------------------------------------------------ */

export type ForecastMethod = "holt_winters_additive" | "holt_linear" | "seasonal_naive";

type ModelForecast = { means: number[]; sigma: number; varianceMultipliers: number[]; parameters: Record<string, number> };

const ALPHAS = [0.1, 0.2, 0.4, 0.6, 0.8];
const BETAS = [0.01, 0.05, 0.1, 0.2];
const GAMMAS = [0.05, 0.1, 0.3];

function runHolt(values: number[], period: number | null, alpha: number, beta: number, gamma: number) {
  const m = period ?? 1;
  let level: number;
  let trend: number;
  let seasonals: number[];
  let start: number;
  if (period) {
    const first = values.slice(0, m);
    const second = values.slice(m, 2 * m);
    level = mean(first);
    trend = (mean(second) - level) / m;
    seasonals = first.map((value) => value - level);
    start = 0;
  } else {
    level = values[0];
    trend = values[1] - values[0];
    seasonals = [0];
    start = 1;
  }
  let sse = 0;
  let count = 0;
  for (let t = start; t < values.length; t += 1) {
    const s = period ? seasonals[t % m] : 0;
    const predicted = level + trend + s;
    const error = values[t] - predicted;
    // Errors during the initialisation window are not scored.
    if (t >= (period ? m : 2)) {
      sse += error * error;
      count += 1;
    }
    const previousLevel = level;
    level = alpha * (values[t] - s) + (1 - alpha) * (level + trend);
    trend = beta * (level - previousLevel) + (1 - beta) * trend;
    if (period) seasonals[t % m] = gamma * (values[t] - level) + (1 - gamma) * s;
  }
  return { level, trend, seasonals, sse, count };
}

function fitHolt(values: number[], period: number | null, horizon: number): ModelForecast {
  let best: { alpha: number; beta: number; gamma: number; run: ReturnType<typeof runHolt> } | null = null;
  for (const alpha of ALPHAS) {
    for (const beta of BETAS) {
      for (const gamma of period ? GAMMAS : [0]) {
        const run = runHolt(values, period, alpha, beta, gamma);
        if (!best || run.sse < best.run.sse - 1e-12) best = { alpha, beta, gamma, run };
      }
    }
  }
  const chosen = best as NonNullable<typeof best>;
  const { level, trend, seasonals, sse, count } = chosen.run;
  const m = period ?? 1;
  const n = values.length;
  const means = Array.from({ length: horizon }, (_, index) => {
    const h = index + 1;
    return level + h * trend + (period ? seasonals[(n + h - 1) % m] : 0);
  });
  const varianceMultipliers = Array.from({ length: horizon }, (_, index) => {
    const h = index + 1;
    let total = 1;
    for (let j = 1; j < h; j += 1) {
      const c = chosen.alpha * (1 + j * chosen.beta) + (period && j % m === 0 ? chosen.gamma : 0);
      total += c * c;
    }
    return total;
  });
  return {
    means,
    sigma: count ? Math.sqrt(sse / count) : 0,
    varianceMultipliers,
    parameters: { alpha: chosen.alpha, beta: chosen.beta, ...(period ? { gamma: chosen.gamma, period } : {}) },
  };
}

function seasonalNaive(values: number[], period: number, horizon: number): ModelForecast {
  const m = Math.max(1, Math.min(period, values.length));
  const n = values.length;
  const means = Array.from({ length: horizon }, (_, index) => values[n - m + (index % m)]);
  const errors: number[] = [];
  for (let t = m; t < n; t += 1) errors.push(values[t] - values[t - m]);
  const sigma = errors.length ? Math.sqrt(errors.reduce((total, e) => total + e * e, 0) / errors.length) : 0;
  return {
    means,
    sigma,
    varianceMultipliers: Array.from({ length: horizon }, (_, index) => Math.floor(index / m) + 1),
    parameters: { period: m },
  };
}

export function chooseMethod(points: number, period: number | null): ForecastMethod {
  if (period && points >= 2 * period + 2) return "holt_winters_additive";
  if (!period && points >= 8) return "holt_linear";
  return "seasonal_naive";
}

function runMethod(method: ForecastMethod, values: number[], period: number | null, horizon: number): ModelForecast {
  if (method === "holt_winters_additive") return fitHolt(values, period, horizon);
  if (method === "holt_linear") return fitHolt(values, null, horizon);
  return seasonalNaive(values, period ?? 1, horizon);
}

/* ------------------------------------------------------------------ */
/* Evaluation                                                          */
/* ------------------------------------------------------------------ */

export type ErrorMetrics = {
  /** Mean absolute error, in demand units. */
  mae: number;
  /** Mean absolute percentage error (%), over weeks with non-zero actuals; null if none. */
  mape: number | null;
  /** Symmetric MAPE (%), 0..200. */
  smape: number;
  evaluatedPoints: number;
};

export function errorMetrics(actual: number[], predicted: number[]): ErrorMetrics {
  if (actual.length !== predicted.length || !actual.length) throw new Error("Metrics need equal, non-empty series.");
  let absolute = 0;
  let percentage = 0;
  let percentageCount = 0;
  let symmetric = 0;
  actual.forEach((value, index) => {
    const error = Math.abs(value - predicted[index]);
    absolute += error;
    if (value !== 0) {
      percentage += error / Math.abs(value);
      percentageCount += 1;
    }
    const denominator = Math.abs(value) + Math.abs(predicted[index]);
    symmetric += denominator ? (2 * error) / denominator : 0;
  });
  return {
    mae: round(absolute / actual.length, 4),
    mape: percentageCount ? round((percentage / percentageCount) * 100, 2) : null,
    smape: round((symmetric / actual.length) * 100, 2),
    evaluatedPoints: actual.length,
  };
}

export type BacktestResult = {
  method: ForecastMethod;
  baselineMethod: "seasonal_naive";
  baselinePeriod: number;
  horizon: number;
  minimumTraining: number;
  origins: number;
  model: ErrorMetrics | null;
  baseline: ErrorMetrics | null;
  /** null when there was not enough history to backtest. */
  betterThanBaseline: boolean | null;
};

export const MINIMUM_BACKTEST_ORIGINS = 4;

/**
 * Walk-forward backtest: for each origin t, fit on weeks [0, t) and forecast
 * week t + horizon - 1. The model is refitted at every origin, so no future
 * data leaks into a forecast. "Better" means strictly lower MAE.
 */
export function backtestForecast(
  values: number[],
  period: number | null,
  options: { horizon?: number; minimumTraining?: number } = {},
): BacktestResult {
  const horizon = options.horizon ?? 1;
  const method = chooseMethod(values.length, period);
  const minimumTraining = options.minimumTraining ?? (period ? 2 * period + 2 : 8);
  const baselinePeriod = period ?? 1;
  const actual: number[] = [];
  const predicted: number[] = [];
  const baseline: number[] = [];
  for (let origin = minimumTraining; origin + horizon - 1 < values.length; origin += 1) {
    const train = values.slice(0, origin);
    const trainMethod = chooseMethod(train.length, period);
    actual.push(values[origin + horizon - 1]);
    predicted.push(runMethod(trainMethod, train, period, horizon).means[horizon - 1]);
    baseline.push(seasonalNaive(train, baselinePeriod, horizon).means[horizon - 1]);
  }
  const enough = actual.length >= MINIMUM_BACKTEST_ORIGINS;
  const modelMetrics = enough ? errorMetrics(actual, predicted) : null;
  const baselineMetrics = enough ? errorMetrics(actual, baseline) : null;
  return {
    method,
    baselineMethod: "seasonal_naive",
    baselinePeriod,
    horizon,
    minimumTraining,
    origins: actual.length,
    model: modelMetrics,
    baseline: baselineMetrics,
    betterThanBaseline:
      modelMetrics && baselineMetrics ? modelMetrics.mae < baselineMetrics.mae : null,
  };
}

/* ------------------------------------------------------------------ */
/* Public forecast entry point                                         */
/* ------------------------------------------------------------------ */

export type ForecastPoint = {
  weekStart: string;
  mean: number;
  lower80: number;
  upper80: number;
  lower95: number;
  upper95: number;
};

export type ForecastFlag =
  | "not_better_than_baseline"
  | "model_is_baseline"
  | "insufficient_history_for_backtest"
  | "less_than_one_year_of_history"
  | "intervals_clipped_at_zero";

export type ForecastResult = {
  method: ForecastMethod;
  parameters: Record<string, number>;
  historyWeeks: number;
  trend: TrendResult;
  seasonality: SeasonalityResult;
  points: ForecastPoint[];
  backtest: BacktestResult;
  /** Shortcut for flags.includes("not_better_than_baseline"). */
  notBetterThanBaseline: boolean;
  flags: ForecastFlag[];
  confidence: ConfidenceLevel;
  confidenceReasons: string[];
};

export type ForecastOptions = {
  horizon?: number;
  seasonalPeriods?: number[];
  significanceLevel?: number;
  backtestHorizon?: number;
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Checks the series is weekly, ordered and gap-free; returns the values. */
export function validateWeeklySeries(points: WeeklyPoint[]): number[] {
  if (!points.length) throw new Error("A demand series needs at least one week.");
  const times = points.map((point, index) => parseIsoTimestamp(`points[${index}].weekStart`, point.weekStart.length === 10 ? point.weekStart + "T00:00:00Z" : point.weekStart));
  const problems: string[] = [];
  points.forEach((point, index) => {
    if (!Number.isFinite(point.value) || point.value < 0) problems.push(`Week ${point.weekStart} has an invalid value.`);
    if (index > 0 && times[index] - times[index - 1] !== WEEK_MS) {
      problems.push(`Week ${point.weekStart} is not exactly 7 days after ${points[index - 1].weekStart}.`);
    }
  });
  if (problems.length) {
    throw new Error("Weekly series must be ordered, gap-free and non-negative. Missing weeks must be supplied explicitly (use 0 only if sales were truly zero). " + problems.join(" "));
  }
  return points.map((point) => point.value);
}

export function forecastDemand(points: WeeklyPoint[], options: ForecastOptions = {}): ForecastResult {
  const values = validateWeeklySeries(points);
  const horizon = options.horizon ?? 8;
  if (!Number.isInteger(horizon) || horizon < 1 || horizon > 104) throw new Error("Horizon must be 1..104 weeks.");
  const trend = analyseTrend(values, options.significanceLevel);
  const seasonality = detectSeasonality(values, options.seasonalPeriods);
  const method = chooseMethod(values.length, seasonality.period);
  const model = runMethod(method, values, seasonality.period, horizon);
  const backtest = backtestForecast(values, seasonality.period, { horizon: options.backtestHorizon ?? 1 });

  const flags: ForecastFlag[] = [];
  const reasons: string[] = [];
  let clipped = false;
  const lastTime = Date.parse(points[points.length - 1].weekStart.length === 10 ? points[points.length - 1].weekStart + "T00:00:00Z" : points[points.length - 1].weekStart);
  const forecastPoints = model.means.map((value, index) => {
    const sd = model.sigma * Math.sqrt(model.varianceMultipliers[index]);
    const interval = (z: number) => {
      const lower = value - z * sd;
      if (lower < 0) clipped = true;
      return [round(Math.max(0, lower), 2), round(Math.max(0, value + z * sd), 2)];
    };
    const [lower80, upper80] = interval(1.2816);
    const [lower95, upper95] = interval(1.96);
    return {
      weekStart: new Date(lastTime + (index + 1) * WEEK_MS).toISOString().slice(0, 10),
      mean: round(Math.max(0, value), 2),
      lower80,
      upper80,
      lower95,
      upper95,
    };
  });
  if (clipped) flags.push("intervals_clipped_at_zero");

  let confidence: ConfidenceLevel;
  if (method === "seasonal_naive") {
    flags.push("model_is_baseline");
    reasons.push("History is too short for a smoothing model; the forecast repeats recent weeks (seasonal-naive).");
  }
  if (backtest.betterThanBaseline === null) {
    flags.push("insufficient_history_for_backtest");
    reasons.push(`Too little history to run at least ${MINIMUM_BACKTEST_ORIGINS} walk-forward backtest steps.`);
  }
  // Conservative rule: anything not proven better than the naive baseline on
  // backtest (worse, equal, untested, or the baseline itself) is flagged.
  if (backtest.betterThanBaseline !== true) {
    flags.push("not_better_than_baseline");
    reasons.push(
      backtest.betterThanBaseline === false
        ? `Not better than baseline: backtest MAE ${backtest.model?.mae} vs naive baseline ${backtest.baseline?.mae}. Confidence capped at low.`
        : "Not shown to be better than the naive baseline. Confidence capped at low.",
    );
  }
  if (flags.some((flag) => flag === "not_better_than_baseline" || flag === "model_is_baseline" || flag === "insufficient_history_for_backtest")) {
    confidence = "low";
  } else {
    const smape = backtest.model?.smape ?? 200;
    confidence = smape < 20 ? "high" : smape < 40 ? "medium" : "low";
    reasons.push(`Backtest sMAPE ${smape}% beats the naive baseline (${backtest.baseline?.smape}%).`);
  }
  if (values.length < 52) {
    flags.push("less_than_one_year_of_history");
    if (confidence === "high") confidence = "medium";
    reasons.push("Less than one year of history: yearly seasonality cannot be checked.");
  }

  return {
    method,
    parameters: model.parameters,
    historyWeeks: values.length,
    trend,
    seasonality,
    points: forecastPoints,
    backtest,
    notBetterThanBaseline: flags.includes("not_better_than_baseline"),
    flags,
    confidence,
    confidenceReasons: reasons,
  };
}
