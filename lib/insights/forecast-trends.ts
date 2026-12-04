/**
 * Weekly order and sales history per currency, plus a forecast where there is
 * enough history. Used by GET /api/admin/insights/forecast (read-only).
 *
 * Data comes from two existing read-only backend endpoints, the same ones the
 * Orders and Sales Analytics pages use:
 *   - GET /analytics?range=all  daily totals per market and currency. Complete,
 *                               but the backend only returns the last 90 days.
 *   - GET /orders               individual orders, newest first, capped at 250
 *                               rows by the backend (infra/lambda/index.js listOrders).
 * A week is used only when at least one source covers the whole week, so a
 * cut-off at either limit never shows up as a fake drop in sales.
 *
 * Rules: GBP and NGN (and any other currency) are separate series and are never
 * added together. The current, unfinished week is left out. No customer names
 * or emails leave this module: only weekly counts and totals.
 * The forecast is lib/discovery/forecast.ts. It is shown only when the module
 * can also run its own backtest against the simple baseline; otherwise the
 * screen shows history only and how many more full weeks are needed.
 */

import {
  chooseMethod,
  forecastDemand,
  MINIMUM_BACKTEST_ORIGINS,
  type ForecastFlag,
  type ForecastMethod,
  type ForecastPoint,
  type WeeklyPoint,
} from "@/lib/discovery/forecast";
import type { ConfidenceLevel } from "@/lib/discovery/types";
import { round } from "@/lib/discovery/util";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

export const FORECAST_LABEL = "Estimate, not a promise";
export const FORECAST_HORIZON_WEEKS = 8;
/** The backend's own row cap for GET /orders (infra/lambda/index.js, listOrders). */
export const ORDERS_LIST_LIMIT = 250;

/** Smallest history at which the forecast module uses a smoothing model with no season. */
function firstSmoothingLength(): number {
  let weeks = 1;
  while (chooseMethod(weeks, null) !== "holt_linear" && weeks < 104) weeks += 1;
  return weeks;
}

/**
 * Minimum full weeks before a forecast is shown: enough for the module's
 * smoothing model plus its minimum number of backtest steps against the
 * simple baseline (8 + 4 = 12 today). A detected seasonal pattern can raise it.
 */
export const MINIMUM_FORECAST_WEEKS = firstSmoothingLength() + MINIMUM_BACKTEST_ORIGINS;

export const FORECAST_SOURCE_PATHS = {
  orders: "/orders",
  analytics: "/analytics?range=all&market=all",
} as const;

export const MARKET_NAMES: Record<string, string> = { GB: "United Kingdom", NG: "Nigeria" };
const CURRENCY_MARKET: Record<string, string> = { GBP: "GB", NGN: "NG" };

export const METHOD_LABELS: Record<ForecastMethod, string> = {
  holt_winters_additive: "Trend and repeating pattern (Holt-Winters)",
  holt_linear: "Trend only (Holt)",
  seasonal_naive: "Repeat of recent weeks (simple guess)",
};

export type OrderHistoryRow = { total: number; currency: string; paymentStatus: string; createdAt: string };
export type DailyAggregateRow = {
  day: string;
  marketCode: string;
  currency: string;
  orderCount: number;
  paidOrders: number;
  paidValue: number;
};

export type ForecastTrendsInput = {
  now: string;
  /** null when the order list could not be loaded. */
  orders: OrderHistoryRow[] | null;
  /** null when the analytics totals could not be loaded. coveredFrom is the backend's trendFrom. */
  daily: { rows: DailyAggregateRow[]; coveredFrom: string } | null;
  ordersLimit?: number;
  horizon?: number;
  dataWarnings?: string[];
};

export type MetricKey = "paid_orders" | "paid_sales";

export type MetricForecast = {
  method: ForecastMethod;
  methodLabel: string;
  points: ForecastPoint[];
  beatBaseline: boolean;
  modelMae: number | null;
  baselineMae: number | null;
  backtestSteps: number;
  confidence: ConfidenceLevel;
  confidenceReasons: string[];
  trendDirection: "rising" | "falling" | "flat" | "insufficient_data";
  trendNote: string;
  seasonalityNote: string;
  flags: ForecastFlag[];
};

export type MetricSeries = {
  metric: MetricKey;
  label: string;
  /** "orders" for counts, otherwise the ISO currency code. */
  unit: string;
  history: WeeklyPoint[];
  forecast: MetricForecast | null;
  /** Full weeks of history the forecast needs; 0 when a forecast is shown. */
  weeksRequired: number;
  weeksNeeded: number;
  notReadyReason: string | null;
};

export type MarketSeries = {
  currency: string;
  marketCodes: string[];
  marketName: string;
  historyFrom: string | null;
  historyTo: string | null;
  historyWeeks: number;
  metrics: MetricSeries[];
};

export type ForecastTrendsResponse = {
  readOnly: true;
  status: "ready" | "not_connected";
  label: string;
  generatedAt: string;
  /** Monday (UTC) of the most recent finished week. */
  lastCompleteWeekStart: string;
  minimumWeeks: number;
  horizonWeeks: number;
  markets: MarketSeries[];
  sources: string[];
  dataWarnings: string[];
};

function weekStartOf(time: number): number {
  const day = Math.floor(time / DAY_MS) * DAY_MS;
  const weekday = new Date(day).getUTCDay(); // 0 = Sunday
  return day - ((weekday + 6) % 7) * DAY_MS;
}

const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

function parseTime(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const time = Date.parse(value.length === 10 ? value + "T00:00:00Z" : value);
  return Number.isFinite(time) ? time : null;
}

type WeekCell = { orders: number; paidOrders: number; paidValue: number };
const emptyCell = (): WeekCell => ({ orders: 0, paidOrders: 0, paidValue: 0 });

function cell(map: Map<string, Map<number, WeekCell>>, currency: string, week: number): WeekCell {
  let weeks = map.get(currency);
  if (!weeks) map.set(currency, (weeks = new Map()));
  let value = weeks.get(week);
  if (!value) weeks.set(week, (value = emptyCell()));
  return value;
}

function marketNameFor(codes: string[], currency: string): string {
  const names = codes.map((code) => MARKET_NAMES[code] ?? code);
  return names.length ? names.join(" and ") : `Market not recorded (${currency})`;
}

function buildMetric(
  metric: MetricKey,
  history: WeeklyPoint[],
  unit: string,
  horizon: number,
  warnings: string[],
  currency: string,
): MetricSeries {
  const label = metric === "paid_orders" ? "Paid orders per week" : `Paid sales per week (${currency})`;
  const base = { metric, label, unit, history };
  const notReady = (required: number, reason: string): MetricSeries => ({
    ...base,
    forecast: null,
    weeksRequired: required,
    weeksNeeded: Math.max(1, required - history.length),
    notReadyReason: reason,
  });
  if (history.length < MINIMUM_FORECAST_WEEKS) {
    return notReady(
      MINIMUM_FORECAST_WEEKS,
      `A forecast needs at least ${MINIMUM_FORECAST_WEEKS} full weeks of history so it can be checked against a simple guess; there ${history.length === 1 ? "is" : "are"} ${history.length}.`,
    );
  }
  let result;
  try {
    result = forecastDemand(history, { horizon });
  } catch (error) {
    warnings.push(`${currency} ${label.toLowerCase()}: the forecast could not run (${error instanceof Error ? error.message : "unknown error"}).`);
    return notReady(MINIMUM_FORECAST_WEEKS, "The forecast could not run on this history, so only the history is shown.");
  }
  if (result.backtest.betterThanBaseline === null) {
    // A repeating pattern was found, which needs more history before the check can run.
    const required = result.backtest.minimumTraining + MINIMUM_BACKTEST_ORIGINS + result.backtest.horizon - 1;
    return notReady(
      required,
      `A repeating ${result.seasonality.period}-week pattern was found. Checking a forecast that uses it needs at least ${required} full weeks; there are ${history.length}.`,
    );
  }
  return {
    ...base,
    forecast: {
      method: result.method,
      methodLabel: METHOD_LABELS[result.method],
      points: result.points,
      beatBaseline: result.backtest.betterThanBaseline === true,
      modelMae: result.backtest.model?.mae ?? null,
      baselineMae: result.backtest.baseline?.mae ?? null,
      backtestSteps: result.backtest.origins,
      confidence: result.confidence,
      confidenceReasons: result.confidenceReasons,
      trendDirection: result.trend.direction,
      trendNote: result.trend.note,
      seasonalityNote: result.seasonality.note,
      flags: result.flags,
    },
    weeksRequired: MINIMUM_FORECAST_WEEKS,
    weeksNeeded: 0,
    notReadyReason: null,
  };
}

/** Pure: turns already-fetched backend rows into weekly series and forecasts. */
export function buildForecastTrends(input: ForecastTrendsInput): ForecastTrendsResponse {
  const nowTime = parseTime(input.now);
  if (nowTime === null) throw new Error("now must be an ISO timestamp.");
  const horizon = input.horizon ?? FORECAST_HORIZON_WEEKS;
  const limit = input.ordersLimit ?? ORDERS_LIST_LIMIT;
  const lastComplete = weekStartOf(nowTime) - WEEK_MS;
  const warnings = [...(input.dataWarnings ?? [])];
  const sources: string[] = [];

  // Which weeks each source covers in full.
  let dailyFrom: number | null = null;
  if (input.daily) {
    const from = parseTime(input.daily.coveredFrom);
    if (from === null) {
      warnings.push("Daily sales totals had no valid start date, so they were not used.");
    } else {
      const start = weekStartOf(from);
      dailyFrom = start === from ? start : start + WEEK_MS;
      sources.push(`Daily sales totals (Sales Analytics), complete from ${isoDay(dailyFrom)}`);
    }
  }
  let ordersFrom: number | null = null;
  const validOrders: Array<OrderHistoryRow & { time: number }> = [];
  if (input.orders) {
    let skipped = 0;
    for (const order of input.orders) {
      const time = parseTime(order?.createdAt);
      if (time === null || typeof order.currency !== "string" || !order.currency || !Number.isFinite(Number(order.total))) {
        skipped += 1;
        continue;
      }
      validOrders.push({ ...order, time });
    }
    if (skipped) warnings.push(`${skipped} order(s) had no valid date, currency or total and were left out.`);
    if (input.orders.length < limit) {
      ordersFrom = Number.NEGATIVE_INFINITY;
      sources.push("Order list (Orders page): every order");
    } else {
      const oldest = Math.min(...validOrders.map((order) => order.time));
      ordersFrom = Number.isFinite(oldest) ? weekStartOf(oldest) + WEEK_MS : null;
      if (ordersFrom !== null) {
        sources.push(`Order list (Orders page): latest ${limit} orders, complete from ${isoDay(ordersFrom)}`);
      }
    }
  }
  const starts = [dailyFrom, ordersFrom].filter((value): value is number => value !== null);
  const coverageFrom = starts.length ? Math.min(...starts) : null;
  if (coverageFrom !== null && Number.isFinite(coverageFrom)) {
    const reasons = [
      input.orders ? `the order list returns only the latest ${limit} orders` : "the order list could not be loaded",
      dailyFrom !== null ? "daily totals cover only the last 90 days" : "daily totals could not be loaded",
    ];
    warnings.push(
      `History before ${isoDay(coverageFrom)} is not shown: ${reasons.join(" and ")}. Older weeks need a longer order-history feed from the Zayvi developers (Team One).`,
    );
  }

  // Aggregate per currency and week, choosing one source per week.
  const fromDaily = new Map<string, Map<number, WeekCell>>();
  const fromOrders = new Map<string, Map<number, WeekCell>>();
  const marketCodes = new Map<string, Set<string>>();
  const noteMarket = (currency: string, code: string | undefined) => {
    if (!marketCodes.has(currency)) marketCodes.set(currency, new Set());
    if (code) marketCodes.get(currency)?.add(code);
  };
  for (const row of input.daily?.rows ?? []) {
    const time = parseTime(row?.day);
    if (time === null || typeof row.currency !== "string" || !row.currency) continue;
    const week = weekStartOf(time);
    const target = cell(fromDaily, row.currency, week);
    target.orders += Number(row.orderCount) || 0;
    target.paidOrders += Number(row.paidOrders) || 0;
    target.paidValue += Number(row.paidValue) || 0;
    noteMarket(row.currency, row.marketCode);
  }
  for (const order of validOrders) {
    const week = weekStartOf(order.time);
    const target = cell(fromOrders, order.currency, week);
    target.orders += 1;
    if (order.paymentStatus === "paid") {
      target.paidOrders += 1;
      target.paidValue += Number(order.total);
    }
    noteMarket(order.currency, CURRENCY_MARKET[order.currency]);
  }

  const markets: MarketSeries[] = [];
  for (const currency of [...marketCodes.keys()].sort()) {
    const codes = [...(marketCodes.get(currency) ?? [])].sort();
    // One source per week: daily totals inside their window, the order list before it.
    const valueAt = (week: number): WeekCell =>
      (dailyFrom !== null && week >= dailyFrom ? fromDaily : fromOrders).get(currency)?.get(week) ?? emptyCell();
    // Start at the first covered, finished week with any order in this currency.
    const activeWeeks = [...(fromOrders.get(currency)?.keys() ?? []), ...(fromDaily.get(currency)?.keys() ?? [])]
      .filter((week) => coverageFrom !== null && week >= coverageFrom && week <= lastComplete && valueAt(week).orders > 0);
    const weekly: Array<{ week: number; value: WeekCell }> = [];
    if (activeWeeks.length) {
      for (let week = Math.min(...activeWeeks); week <= lastComplete; week += WEEK_MS) weekly.push({ week, value: valueAt(week) });
    }
    const ordersHistory = weekly.map(({ week, value }) => ({ weekStart: isoDay(week), value: value.paidOrders }));
    const salesHistory = weekly.map(({ week, value }) => ({ weekStart: isoDay(week), value: round(value.paidValue, 2) }));
    markets.push({
      currency,
      marketCodes: codes,
      marketName: marketNameFor(codes, currency),
      historyFrom: weekly.length ? isoDay(weekly[0].week) : null,
      historyTo: weekly.length ? isoDay(weekly[weekly.length - 1].week) : null,
      historyWeeks: weekly.length,
      metrics: [
        buildMetric("paid_orders", ordersHistory, "orders", horizon, warnings, currency),
        buildMetric("paid_sales", salesHistory, currency, horizon, warnings, currency),
      ],
    });
  }

  return {
    readOnly: true,
    status: input.orders === null && input.daily === null ? "not_connected" : "ready",
    label: FORECAST_LABEL,
    generatedAt: new Date(nowTime).toISOString(),
    lastCompleteWeekStart: isoDay(lastComplete),
    minimumWeeks: MINIMUM_FORECAST_WEEKS,
    horizonWeeks: horizon,
    markets,
    sources,
    dataWarnings: warnings,
  };
}

/** Read-only data port: one GET-style method. */
export type ForecastReadPort = {
  get(path: string): Promise<{ ok: boolean; status: number; data: unknown }>;
};

function field(data: unknown, key: string): unknown {
  return data && typeof data === "object" ? (data as Record<string, unknown>)[key] : undefined;
}

/**
 * Loads both sources and builds the series. If one source fails, the other is
 * used with a warning. If both fail because the backend is not configured
 * (503), the screen shows "data not connected"; other failures are errors.
 */
export async function loadForecastTrends(
  port: ForecastReadPort,
  options: { now: string },
): Promise<{ status: number; body: ForecastTrendsResponse | { error: string } }> {
  const [orders, analytics] = await Promise.all([
    port.get(FORECAST_SOURCE_PATHS.orders),
    port.get(FORECAST_SOURCE_PATHS.analytics),
  ]);
  const ordersRows = orders.ok ? field(orders.data, "orders") : undefined;
  const dailyRows = analytics.ok ? field(analytics.data, "daily") : undefined;
  const coveredFrom = analytics.ok ? field(analytics.data, "trendFrom") : undefined;
  const ordersUsable = orders.ok && Array.isArray(ordersRows);
  const dailyUsable = analytics.ok && Array.isArray(dailyRows) && typeof coveredFrom === "string";

  if (!ordersUsable && !dailyUsable) {
    const notConfigured = orders.status === 503 || analytics.status === 503;
    if (notConfigured) {
      return { status: 200, body: buildForecastTrends({ now: options.now, orders: null, daily: null }) };
    }
    return { status: 502, body: { error: "Unable to load order history for the forecast." } };
  }
  const warnings: string[] = [];
  if (!ordersUsable) warnings.push("The order list could not be loaded, so only the last 90 days of daily totals are used.");
  if (!dailyUsable) warnings.push("Daily sales totals could not be loaded, so only the order list is used.");
  return {
    status: 200,
    body: buildForecastTrends({
      now: options.now,
      orders: ordersUsable ? (ordersRows as OrderHistoryRow[]) : null,
      daily: dailyUsable ? { rows: dailyRows as DailyAggregateRow[], coveredFrom: coveredFrom as string } : null,
      dataWarnings: warnings,
    }),
  };
}
