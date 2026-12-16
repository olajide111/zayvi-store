import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {NextRequest} from 'next/server';
import ForecastTrendsView from '../components/admin/ForecastTrendsView';
import ForecastTrendsPage from '../app/admin/insights/forecast/page';
import {GET as forecastRoute} from '../app/api/admin/insights/forecast/route';
import {adminGroups} from '../components/admin/admin-navigation';
import {ADMIN_COOKIE} from '../lib/admin-auth';
import {buildForecastTrends, type OrderHistoryRow} from '../lib/insights/forecast-trends';

// Test-only sample data. Nothing here is shown on the real screen.
const NOW = '2026-12-02T12:00:00Z';
const LAST_WEEK = Date.parse('2026-11-23T00:00:00Z');
const WEEK = 7 * 86400000;
function ordersFor(currency: string, counts: number[], price: number): OrderHistoryRow[] {
  return counts.flatMap((count, index) => Array.from({length: count}, (_, n) => ({
    total: price, currency, paymentStatus: 'paid',
    createdAt: new Date(LAST_WEEK - (counts.length - 1 - index) * WEEK + 86400000 + n * 60000).toISOString(),
  })));
}
const real = () => buildForecastTrends({
  now: NOW,
  orders: [...ordersFor('GBP', Array.from({length: 16}, (_, index) => 4 + index), 25), ...ordersFor('NGN', [1, 2, 1], 12000)],
  daily: null,
});

test('real state: one h1, how-to-read, separate currencies, labelled estimate and baseline check, no buttons', () => {
  const html = renderToStaticMarkup(<ForecastTrendsView data={real()} />);
  assert.equal((html.match(/<h1/g) ?? []).length, 1);
  assert.match(html, /<h1[^>]*>Forecast and trends<\/h1>/);
  assert.match(html, /How to read this/);
  assert.match(html, /United Kingdom \(GBP\)/);
  assert.match(html, /Nigeria \(NGN\)/);
  assert.match(html, /Estimate, not a promise/);
  assert.match(html, /Beat the simple guess: (Yes|No)\./);
  assert.match(html, /confidence/);
  assert.match(html, /role="img"/);
  assert.match(html, /Dashed line: estimate/, 'line styles are named in text, not colour only');
  assert.match(html, /History only, no forecast yet\./);
  assert.match(html, /9 more full weeks are needed\./, 'NGN has 3 weeks; 12 are needed');
  assert.match(html, /<strong>Assumption:<\/strong>/);
  assert.match(html, /never added to other currencies/);
  assert.match(html, /<th scope="col"[^>]*>Likely range \(80%\)<\/th>/);
  assert.doesNotMatch(html, /<button/, 'read-only: no buttons');
  assert.doesNotMatch(html, /<svg(?![^>]*aria-hidden="true")(?![^>]*role="img")/, 'every svg is decorative (aria-hidden) or a labelled chart');
});

test('empty state: no orders says what is missing and shows no chart or estimate', () => {
  const html = renderToStaticMarkup(<ForecastTrendsView data={buildForecastTrends({now: NOW, orders: [], daily: null})} />);
  assert.match(html, /No orders yet/);
  assert.match(html, /at least 12 full weeks/);
  assert.doesNotMatch(html, /role="img"/);
  assert.doesNotMatch(html, /Estimate, not a promise<\/span>/);
});

test('not connected state names who must act and invents nothing', () => {
  const html = renderToStaticMarkup(<ForecastTrendsView data={buildForecastTrends({now: NOW, orders: null, daily: null})} />);
  assert.match(html, /Order data is not connected/);
  assert.match(html, /Team One/);
  assert.match(html, /Nothing has been estimated/);
  assert.doesNotMatch(html, /role="img"/);
});

test('error and loading states', () => {
  const error = renderToStaticMarkup(<ForecastTrendsView data={null} error="Unable to load order history for the forecast." />);
  assert.match(error, /role="alert"[^>]*>Unable to load order history for the forecast\./);
  const loading = renderToStaticMarkup(<ForecastTrendsPage />);
  assert.match(loading, /Loading order history/);
  assert.match(loading, /How to read this/);
});

test('navigation lists the forecast with commerce intelligence tools', () => {
  const insights = adminGroups.find(group => group.label === 'Commerce intelligence');
  const titles = insights?.items.map(item => item.title) ?? [];
  assert.ok(titles.indexOf('Forecast and trends') > titles.indexOf('Discovery Ranking'));
  assert.equal(insights?.items.find(item => item.title === 'Forecast and trends')?.href, '/admin/insights/forecast');
});

// Route auth is tested here because this runner bundles to CommonJS, where next/server resolves.
test('forecast route returns 401 without a valid admin session', async () => {
  const none = await forecastRoute(new NextRequest('https://zayvi.store/api/admin/insights/forecast'));
  assert.equal(none.status, 401);
  assert.deepEqual(await none.json(), {error: 'Unauthorised'});
  const forged = await forecastRoute(new NextRequest('https://zayvi.store/api/admin/insights/forecast', {headers: {cookie: `${ADMIN_COOKIE}=1.${'a'.repeat(64)}`}}));
  assert.equal(forged.status, 401);
});
