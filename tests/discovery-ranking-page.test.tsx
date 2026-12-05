import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
import CostSettingsPanel from '../components/admin/CostSettingsPanel';
import DiscoveryRankingView, {sortRankedItems} from '../components/admin/DiscoveryRankingView';
import DiscoveryRankingPage from '../app/admin/discovery/ranking/page';
import ProductDiscoveryPage from '../app/admin/discovery/page';
import {NextRequest} from 'next/server';
import {ADMIN_COOKIE, createAdminSession} from '../lib/admin-auth';
import {GET as rankingRoute} from '../app/api/admin/discovery/ranking/route';
import {buildAdminDiscoveryRanking, type AdminRankingResponse} from '../lib/discovery/admin-ranking';

const fixture = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/discovery/admin-candidates.json'), 'utf8'));
const DISCLAIMER = 'Scores are decision support only, based on the supplier data entered. They do not predict sales unless demand data is supplied.';
const data = (): AdminRankingResponse =>
  buildAdminDiscoveryRanking({candidates: fixture.candidates, batches: fixture.batches, suppliers: fixture.suppliers, now: '2026-12-02T12:00:00Z'});

test('ranked view shows the disclaimer, confidence badges, missing data and no invented demand number', () => {
  const html = renderToStaticMarkup(<DiscoveryRankingView data={data()} market="all" />);
  assert.ok(html.includes(DISCLAIMER));
  assert.match(html, /<main/);
  assert.match(html, /<h1[^>]*>Discovery ranking<\/h1>/);
  assert.match(html, /<th scope="col"[^>]*>Confidence<\/th>/);
  assert.match(html, /<th scope="row"[^>]*>Bamboo Chopping Board 30cm/);
  assert.equal((html.match(/Low confidence/g) ?? []).length, 2, 'each row has a text confidence badge, not colour only');
  assert.equal((html.match(/No demand data/g) ?? []).length, 2);
  assert.doesNotMatch(html, /Demand factor \d/, 'no demand number is shown when demand data is absent');
  assert.match(html, /No overall score/);
  assert.match(html, /Merged group: 2 supplier records/);
  assert.match(html, /<details[^>]*>\s*<summary[^>]*>Why this score: Bamboo Chopping Board 30cm \(GB\)/);
  assert.match(html, /Factor breakdown/);
  assert.match(html, /margin: landed cost and fee inputs/);
  assert.match(html, /supplier-feed-batch:batch-001 \(ERP nightly export\)/);
  assert.match(html, /supplier feed, internal use/);
  assert.match(html, /Already reviewed \(not re-scored\)/);
  assert.match(html, /Ceramic Mug Set of Four/);
  assert.match(html, /Not ranked/);
  assert.match(html, /<label for="ranking-market"/);
  assert.equal((html.match(/href="\/admin\/discovery"/g) ?? []).length, 4, 'heading, notice and one review link per row point to the existing page');
  assert.match(html, /Approve or reject on candidates page<span class="sr-only">: Rechargeable Desk Fan<\/span>/);
  assert.doesNotMatch(html, /<button/, 'no approve, reject or publish buttons on this page');
});

test('demand figures appear only when the engine has demand data, and badges name every level', () => {
  const result = data();
  const [first, second] = result.items;
  result.items = [
    {...first, confidence: 'high', demandDataAvailable: true, factors: first.factors.map(factor => factor.factor === 'demand' ? {...factor, score: 64} : factor)},
    {...second, confidence: 'medium'},
  ];
  const html = renderToStaticMarkup(<DiscoveryRankingView data={result} market="GB" />);
  assert.match(html, /Demand factor 64 of 100/);
  assert.match(html, /High confidence/);
  assert.match(html, /Medium confidence/);
  assert.equal((html.match(/No demand data/g) ?? []).length, 1);
});

test('page shell renders the disclaimer while loading, and the existing page links to the ranked view', () => {
  const html = renderToStaticMarkup(<DiscoveryRankingPage />);
  assert.ok(html.includes(DISCLAIMER));
  assert.match(html, /Loading ranking/);
  const existing = renderToStaticMarkup(<ProductDiscoveryPage />);
  assert.match(existing, /href="\/admin\/discovery\/ranking"[^>]*>Ranked view<\/a>/);
  assert.match(existing, /Import supplier feed/, 'existing page content is unchanged');
});

// Route auth is tested here because this runner bundles to CommonJS, where next/server resolves.
test('ranking route returns 401 without a valid admin session and checks auth before anything else', async () => {
  const url = 'https://zayvi.store/api/admin/discovery/ranking';
  const none = await rankingRoute(new NextRequest(url));
  assert.equal(none.status, 401);
  assert.deepEqual(await none.json(), {error: 'Unauthorised'});
  const forged = await rankingRoute(new NextRequest(url + '?market=XX', {headers: {cookie: `${ADMIN_COOKIE}=1.${'a'.repeat(64)}`}}));
  assert.equal(forged.status, 401, 'auth is checked before the market parameter');

  const saved = {secret: process.env.ZAYVI_UPLOAD_SECRET, password: process.env.ZAYVI_ADMIN_PASSWORD};
  process.env.ZAYVI_UPLOAD_SECRET = 'test-only-secret';
  process.env.ZAYVI_ADMIN_PASSWORD = 'test-only-password';
  try {
    const session = createAdminSession();
    assert.ok(session);
    // An invalid market is refused after auth and before any AWS call, so no network is used here.
    const bad = await rankingRoute(new NextRequest(url + '?market=US', {headers: {cookie: `${ADMIN_COOKIE}=${session}`}}));
    assert.equal(bad.status, 400);
  } finally {
    if (saved.secret === undefined) delete process.env.ZAYVI_UPLOAD_SECRET; else process.env.ZAYVI_UPLOAD_SECRET = saved.secret;
    if (saved.password === undefined) delete process.env.ZAYVI_ADMIN_PASSWORD; else process.env.ZAYVI_ADMIN_PASSWORD = saved.password;
  }
});

test('ranking route accepts cost settings in the URL: login first, then bad settings are refused before any AWS call', async () => {
  const url = 'https://zayvi.store/api/admin/discovery/ranking';
  const settings = (value: unknown) => '?costSettings=' + encodeURIComponent(typeof value === 'string' ? value : JSON.stringify(value));
  const none = await rankingRoute(new NextRequest(url + settings({GB: {priceMultiplier: 2}})));
  assert.equal(none.status, 401);
  const saved = {secret: process.env.ZAYVI_UPLOAD_SECRET, password: process.env.ZAYVI_ADMIN_PASSWORD};
  process.env.ZAYVI_UPLOAD_SECRET = 'test-only-secret';
  process.env.ZAYVI_ADMIN_PASSWORD = 'test-only-password';
  try {
    const headers = {cookie: `${ADMIN_COOKIE}=${createAdminSession()}`};
    const incomplete = await rankingRoute(new NextRequest(url + settings({GB: {priceMultiplier: 2}}), {headers}));
    assert.equal(incomplete.status, 400);
    assert.match((await incomplete.json()).error, /required/);
    const notJson = await rankingRoute(new NextRequest(url + settings('nope'), {headers}));
    assert.equal(notJson.status, 400);
  } finally {
    if (saved.secret === undefined) delete process.env.ZAYVI_UPLOAD_SECRET; else process.env.ZAYVI_UPLOAD_SECRET = saved.secret;
    if (saved.password === undefined) delete process.env.ZAYVI_ADMIN_PASSWORD; else process.env.ZAYVI_ADMIN_PASSWORD = saved.password;
  }
});

test('cost settings panel renders both markets with labelled fields and says where it saves', () => {
  const html = renderToStaticMarkup(<CostSettingsPanel saved={{}} onSave={() => {}} />);
  assert.match(html, /Cost settings \(for the margin score\)/);
  for (const id of ['cost-GB-priceMultiplier', 'cost-NG-paymentFeePercent', 'cost-GB-usdRate']) assert.ok(html.includes(`for="${id}"`) && html.includes(`id="${id}"`), id);
  assert.match(html, /stay in this browser; nothing is saved on the server/);
  assert.match(html, /VAT, customs duty, marketing and returns are not included/);
});

test('margin column shows profit per sale, flags losses, and sorts highest margin first with unknowns last', () => {
  const base = data();
  const make = (id: string, percent: number | null, profit = 1) => ({
    ...base.items[0],
    candidateId: id,
    title: `Item ${id}`,
    marginEstimate: percent === null ? null : {currency: 'GBP', supplierCost: 2, plannedPrice: 5, profitPerSale: profit, marginPercent: percent},
  });
  const items = [make('a', 10), make('b', null), make('c', 40, 2.5), make('d', -5, -0.4)];
  assert.deepEqual(sortRankedItems(items, 'margin').map((item) => item.candidateId), ['c', 'a', 'd', 'b']);
  assert.deepEqual(sortRankedItems(items, 'rank').map((item) => item.candidateId), ['a', 'b', 'c', 'd'], 'default keeps the engine order');
  const html = renderToStaticMarkup(<DiscoveryRankingView data={{...base, items}} market="all" sort="margin" />);
  assert.match(html, /<th scope="col"[^>]*>Estimated margin \(best case\)<\/th>/);
  assert.match(html, /£2\.50 per sale \(40%\)/);
  assert.match(html, /-£0\.40 per sale \(-5%\)[^<]*loses money/);
  assert.match(html, /Not calculated\. Save cost settings for this market\./);
  assert.match(html, /<label for="ranking-sort"/);
});

test('ranking view shows a Search interest column from saved Google Trends data and says it is not sales', () => {
  const html = renderToStaticMarkup(
    <DiscoveryRankingView data={data()} market="all" searchInterest={[{term: 'bamboo', points: [10,10,10,10,30,30,30,30].map((value, i) => ({date: `2026-01-0${i + 1}`, value}))}]} />,
  );
  assert.match(html, /Search interest/);
  assert.match(html, /Rising/);
  assert.match(html, /not sales/);
});
