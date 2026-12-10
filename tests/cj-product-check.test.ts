import test from 'node:test';
import assert from 'node:assert/strict';
import type {FetchLike} from '../lib/discovery/live/cj';
import {checkCjProducts, cleanCjProductId, parseCjProductCheck} from '../lib/discovery/live/cj-product-check';

const product = {
  result: true,
  data: {
    pid: 'P-1',
    sellPrice: '2.50 -- 3.10',
    status: '3',
    variants: [
      {inventories: [{countryCode: 'CN', totalInventory: 120}, {countryCode: 'GB', totalInventory: 0}]},
      {inventories: [{countryCode: 'CN', totalInventory: '30'}]},
    ],
  },
};

test('price is the higher end of a range, status 3 is on sale, stock is summed by country', () => {
  const c = parseCjProductCheck(product, 'P-1');
  assert.ok(c);
  assert.equal(c.usdCost, 3.1);
  assert.equal(c.onSale, true);
  assert.equal(c.stockTotal, 150);
  assert.deepEqual(c.stockByCountry, {CN: 150, GB: 0});
});

test('a different status means not on sale; a missing status or inventory stays unknown', () => {
  assert.equal(parseCjProductCheck({data: {pid: 'P-1', sellPrice: 4, status: '2'}}, 'P-1')?.onSale, false);
  const unknown = parseCjProductCheck({data: {pid: 'P-1', sellPrice: 4}}, 'P-1');
  assert.equal(unknown?.onSale, null);
  assert.equal(unknown?.stockTotal, null);
});

test('zero listed stock is zero, not unknown', () => {
  const c = parseCjProductCheck({data: {pid: 'P-1', sellPrice: 4, variants: [{inventories: [{countryCode: 'CN', totalInventory: 0}]}]}}, 'P-1');
  assert.equal(c?.stockTotal, 0);
});

test('nothing, empty data or another product returns null', () => {
  assert.equal(parseCjProductCheck({}, 'P-1'), null);
  assert.equal(parseCjProductCheck({data: null}, 'P-1'), null);
  assert.equal(parseCjProductCheck({data: {}}, 'P-1'), null);
  assert.equal(parseCjProductCheck({data: {pid: 'OTHER', sellPrice: 3}}, 'P-1'), null);
});

test('bad inventory rows are ignored', () => {
  const c = parseCjProductCheck({data: {pid: 'P-1', sellPrice: 4, variants: [{inventories: [{countryCode: '<x>', totalInventory: 5}, {totalInventory: -3}, null, {countryCode: 'us', totalInventory: 2}]}]}}, 'P-1');
  assert.deepEqual(c?.stockByCountry, {'??': 5, US: 2});
});

test('the product id must be short and plain', () => {
  assert.equal(cleanCjProductId(' 92511400-AB_c '), '92511400-AB_c');
  for (const bad of ['', 'a b', '../x', '1;DROP', 'x'.repeat(65), 5, null, undefined]) assert.equal(cleanCjProductId(bad), null);
});

test('one token, one GET per product, key never leaks, a missing product does not stop the rest', async () => {
  const calls: Array<{url: string; method?: string; headers?: Record<string, string>}> = [];
  const fake = async (url: string, init?: {method?: string; headers?: Record<string, string>}) => {
    calls.push({url, method: init?.method, headers: init?.headers});
    if (url.includes('getAccessToken')) return {ok: true, status: 200, json: async () => ({result: true, data: {accessToken: 'tok-9'}})};
    if (url.includes('pid=GONE')) return {ok: true, status: 200, json: async () => ({result: true, data: null})};
    return {ok: true, status: 200, json: async () => product};
  };
  const out = await checkCjProducts('SECRET-KEY', ['P-1', 'GONE'], fake as unknown as FetchLike, async () => {});
  assert.equal(calls.filter((c) => c.url.includes('getAccessToken')).length, 1);
  const reads = calls.filter((c) => c.url.includes('product/query'));
  assert.equal(reads.length, 2);
  assert.ok(reads.every((c) => c.method === 'GET' && c.headers?.['CJ-Access-Token'] === 'tok-9'));
  assert.equal(out[0].ok, true);
  assert.equal(out[1].ok, false);
  assert.match((out[1] as {message: string}).message, /may have been removed/);
  assert.doesNotMatch(JSON.stringify(out), /SECRET-KEY|tok-9/);
});

test('when CJ limits requests the rest are reported as not checked, not retried', async () => {
  let reads = 0;
  const fake = async (url: string) => {
    if (url.includes('getAccessToken')) return {ok: true, status: 200, json: async () => ({result: true, data: {accessToken: 't'}})};
    reads += 1;
    return {ok: false, status: 429, json: async () => ({})};
  };
  const out = await checkCjProducts('k', ['A', 'B', 'C'], fake as unknown as FetchLike, async () => {});
  assert.equal(reads, 1);
  assert.ok(out.every((o) => !o.ok));
  assert.match((out[2] as {message: string}).message, /slow down/);
});

test('variant SKUs are listed for orders, and odd SKUs or tags are dropped', () => {
  const c = parseCjProductCheck({data: {pid: 'P-1', sellPrice: 4, variants: [
    {variantSku: 'CJ-HOOD-BLK-M', variantNameEn: 'Black M', variantSellPrice: 5.5},
    {variantSku: 'bad sku<script>', variantNameEn: 'x'},
    {variantNameEn: 'no sku'},
  ]}}, 'P-1');
  assert.deepEqual(c?.variants, [{sku: 'CJ-HOOD-BLK-M', name: 'Black M', usdCost: 5.5}]);
  assert.equal(parseCjProductCheck({data: {pid: 'P-1', sellPrice: 4}}, 'P-1')?.variants, undefined);
});
