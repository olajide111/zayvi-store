import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildForecastTrends,
  loadForecastTrends,
  FORECAST_SOURCE_PATHS,
  MINIMUM_FORECAST_WEEKS,
  type OrderHistoryRow,
} from '../lib/insights/forecast-trends';

// Test-only sample data. Nothing here is shown on screen.
const NOW = '2026-12-02T12:00:00Z'; // Wednesday; the last full week starts Monday 23 Nov.
const LAST_WEEK = Date.parse('2026-11-23T00:00:00Z');
const WEEK = 7 * 86400000;
const weekIso = (weeksBack: number) => new Date(LAST_WEEK - weeksBack * WEEK).toISOString().slice(0, 10);

/** counts[i] paid orders in week i (oldest first, last entry = last full week), each worth `price`. */
function ordersFor(currency: string, counts: number[], price: number, extra: Partial<OrderHistoryRow> = {}): Array<OrderHistoryRow & {customerName: string; customerEmail: string}> {
  const rows: Array<OrderHistoryRow & {customerName: string; customerEmail: string}> = [];
  counts.forEach((count, index) => {
    const tuesday = LAST_WEEK - (counts.length - 1 - index) * WEEK + 86400000 + 10 * 3600000;
    for (let n = 0; n < count; n += 1) {
      rows.push({total: price, currency, paymentStatus: 'paid', createdAt: new Date(tuesday + n * 60000).toISOString(),
        customerName: 'Test Person', customerEmail: 'person@example.test', ...extra});
    }
  });
  return rows;
}

const rising = Array.from({length: 20}, (_, index) => 2 + Math.floor(index / 2) + (index % 3)); // 150 orders, under the 250 cap

test('minimum is the forecast module\'s own smoothing threshold plus its backtest steps', () => {
  assert.equal(MINIMUM_FORECAST_WEEKS, 12);
});

test('builds separate weekly series per currency and forecasts only where history is long enough', () => {
  const orders = [
    ...ordersFor('GBP', rising, 20),
    ...ordersFor('NGN', [1, 0, 2, 1, 3], 15000),
    // Current, unfinished week: left out.
    {total: 999, currency: 'GBP', paymentStatus: 'paid', createdAt: '2026-12-01T09:00:00Z'},
    // Unpaid order: counts as activity but not as a paid order or sale.
    {total: 50, currency: 'GBP', paymentStatus: 'unpaid', createdAt: new Date(LAST_WEEK + 3600000).toISOString()},
  ];
  const result = buildForecastTrends({now: NOW, orders, daily: null});
  assert.equal(result.status, 'ready');
  assert.equal(result.lastCompleteWeekStart, '2026-11-23');
  assert.deepEqual(result.markets.map(market => market.currency), ['GBP', 'NGN']);

  const gbp = result.markets[0];
  assert.equal(gbp.marketName, 'United Kingdom');
  assert.equal(gbp.historyWeeks, 20);
  assert.equal(gbp.historyTo, '2026-11-23');
  const [gbpOrders, gbpSales] = gbp.metrics;
  assert.equal(gbpOrders.history.at(-1)?.value, rising.at(-1), 'unpaid and current-week orders are not counted');
  assert.equal(gbpSales.history.at(-1)?.value, (rising.at(-1) as number) * 20);
  assert.ok(gbpOrders.forecast, 'GBP has enough weeks for a forecast');
  assert.equal(gbpOrders.forecast.points.length, 8);
  assert.equal(gbpOrders.forecast.points[0].weekStart, '2026-11-30');
  assert.equal(typeof gbpOrders.forecast.beatBaseline, 'boolean');
  assert.ok(gbpOrders.forecast.points.every(point => point.lower80 <= point.mean && point.mean <= point.upper80));
  assert.equal(gbpOrders.weeksNeeded, 0);

  const ngn = result.markets[1];
  assert.equal(ngn.marketName, 'Nigeria');
  assert.equal(ngn.historyWeeks, 5);
  assert.deepEqual(ngn.metrics[1].history.map(point => point.value), [15000, 0, 30000, 15000, 45000]);
  assert.ok(ngn.metrics.every(metric => metric.forecast === null), 'no forecast is invented for short history');
  assert.equal(ngn.metrics[0].weeksNeeded, MINIMUM_FORECAST_WEEKS - 5);
  assert.match(ngn.metrics[0].notReadyReason ?? '', /at least 12 full weeks/);

  const json = JSON.stringify(result);
  assert.doesNotMatch(json, /Test Person|example\.test/, 'no customer details leave the module');
  assert.ok(!gbpSales.history.some(point => point.value >= 15000), 'NGN amounts never reach the GBP series');
});

test('a forecast that does not beat the simple guess is flagged, not hidden', () => {
  const result = buildForecastTrends({now: NOW, orders: ordersFor('GBP', Array(14).fill(3), 10), daily: null});
  const forecast = result.markets[0].metrics[0].forecast;
  assert.ok(forecast);
  assert.equal(forecast.beatBaseline, false);
  assert.equal(forecast.confidence, 'low');
});

test('a repeating pattern that needs more history than the minimum shows history only, with the exact gap', () => {
  const pattern = Array.from({length: 12}, (_, index) => [2, 8, 14, 4][index % 4]);
  const result = buildForecastTrends({now: NOW, orders: ordersFor('GBP', pattern, 10), daily: null});
  const metric = result.markets[0].metrics[0];
  assert.equal(metric.forecast, null);
  assert.equal(metric.weeksRequired, 14);
  assert.equal(metric.weeksNeeded, 2);
  assert.match(metric.notReadyReason ?? '', /repeating 4-week pattern/);
});

test('a capped order list only uses weeks it covers in full, and says so', () => {
  const orders = ordersFor('GBP', [2, 2, 2, 2, 2, 2], 10).reverse(); // newest first, like the backend
  const result = buildForecastTrends({now: NOW, orders: orders.slice(0, 10), daily: null, ordersLimit: 10});
  // The 10 newest orders reach back into the 5th week from the end; that week may be cut off, so it is dropped.
  assert.equal(result.markets[0].historyFrom, weekIso(3));
  assert.equal(result.markets[0].historyWeeks, 4);
  assert.ok(result.dataWarnings.some(warning => /latest 10 orders/.test(warning)));
});

test('daily totals are used inside their window and the order list before it, without double counting', () => {
  const orders = ordersFor('GBP', [1, 1, 1, 1], 10);
  const daily = {
    coveredFrom: new Date(LAST_WEEK - WEEK + 3 * 86400000).toISOString(), // mid-week: only the week after is fully covered
    rows: [
      {day: weekIso(1), marketCode: 'GB', currency: 'GBP', orderCount: 7, paidOrders: 7, paidValue: 70},
      {day: weekIso(0), marketCode: 'GB', currency: 'GBP', orderCount: 9, paidOrders: 8, paidValue: 80},
      {day: weekIso(0), marketCode: 'NG', currency: 'NGN', orderCount: 1, paidOrders: 1, paidValue: 5000},
    ],
  };
  const result = buildForecastTrends({now: NOW, orders, daily});
  const gbp = result.markets.find(market => market.currency === 'GBP');
  assert.deepEqual(gbp?.metrics[0].history.map(point => point.value), [1, 1, 1, 8]);
  const ngn = result.markets.find(market => market.currency === 'NGN');
  assert.deepEqual(ngn?.metrics[1].history, [{weekStart: weekIso(0), value: 5000}]);
  assert.deepEqual(ngn?.marketCodes, ['NG']);
});

test('no sources at all is "not connected", with no markets and no numbers', () => {
  const result = buildForecastTrends({now: NOW, orders: null, daily: null});
  assert.equal(result.status, 'not_connected');
  assert.deepEqual(result.markets, []);
});

test('loader reads only the two GET paths and handles each failure honestly', async () => {
  const calls: string[] = [];
  const port = (orders: {ok: boolean; status: number; data: unknown}, analytics: {ok: boolean; status: number; data: unknown}) => ({
    get: async (path: string) => {
      calls.push(path);
      return path === FORECAST_SOURCE_PATHS.orders ? orders : analytics;
    },
  });
  const ok = await loadForecastTrends(port({ok: true, status: 200, data: {orders: ordersFor('GBP', [1, 2], 10)}}, {ok: false, status: 500, data: {}}), {now: NOW});
  assert.equal(ok.status, 200);
  assert.ok('markets' in ok.body && ok.body.dataWarnings.some(warning => /Daily sales totals could not be loaded/.test(warning)));
  assert.deepEqual([...new Set(calls)].sort(), [FORECAST_SOURCE_PATHS.analytics, FORECAST_SOURCE_PATHS.orders].sort());

  const offline = await loadForecastTrends(port({ok: false, status: 503, data: {}}, {ok: false, status: 503, data: {}}), {now: NOW});
  assert.equal(offline.status, 200);
  assert.ok('status' in offline.body && offline.body.status === 'not_connected');

  const broken = await loadForecastTrends(port({ok: false, status: 500, data: {}}, {ok: false, status: 500, data: {}}), {now: NOW});
  assert.equal(broken.status, 502);
  assert.deepEqual(broken.body, {error: 'Unable to load order history for the forecast.'});
});
