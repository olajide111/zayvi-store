import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSearchQuery,
  cjListedCount,
  BREADTH_WORDS,
  checkCjWarehouseFilter,
  warehouseVariants,
  cjProductToFeedItem,
  getCjAccessToken,
  parseCjSearchResponse,
  searchCjProducts,
  CjError,
  type FetchLike,
} from '../lib/discovery/live/cj';
import {matchReviewedCjItems, parseCjRequest, parseReviewedCjItems} from '../lib/discovery/live/cj-request';

import { checkCjFulfilment, parseCjFulfilmentRequest } from '../lib/discovery/live/cj-fulfilment';

const OPTIONS = {currency: 'GBP' as const, usdRate: 0.8, rateNote: '1 USD = 0.8 GBP, typed by an admin on 2026-12-04'};
const KEY = 'test-api-key-should-never-appear';

const sample = {
  id: '1001',
  nameEn: '  Travel   Bottle  ',
  sku: 'CJ-TB-01',
  bigImage: 'https://cdn.example.com/a.jpg',
  sellPrice: '2.50 -- 4.00',
  oneCategoryName: 'Home',
  twoCategoryName: 'Drinkware',
  warehouseInventoryNum: 120,
  deliveryCycle: '5-8',
  description: '<p>Leak&nbsp;proof</p><script>x</script>',
};

test('maps a CJ product to a feed item with the converted cost and the rate kept', () => {
  const {item, problems} = cjProductToFeedItem(sample, OPTIONS);
  assert.deepEqual(problems, []);
  assert.ok(item);
  assert.equal(item.externalProductId, '1001');
  assert.equal(item.name, 'Travel Bottle');
  assert.equal(item.category, 'Drinkware');
  assert.equal(item.currency, 'GBP');
  assert.equal(item.originalUnitCost, 4, 'a price range uses the higher end so cost is never understated');
  assert.equal(item.unitCost, 3.2);
  assert.equal(item.leadTimeDays, 8);
  assert.equal(item.stockStatus, 'in_stock');
  assert.equal(item.externalStockQuantity, 120);
  assert.equal(item.fxRate, 0.8);
  assert.match(item.fxRateNote, /typed by an admin/);
  assert.equal(item.source, 'cj-dropshipping');
  assert.equal(item.minimumOrderQuantity, 1);
  assert.doesNotMatch(item.description ?? '', /<|&nbsp;/);
});

test('missing id, name or price is skipped with a plain reason, never invented', () => {
  const noPrice = cjProductToFeedItem({id: '2', nameEn: 'X'}, OPTIONS);
  assert.equal(noPrice.item, null);
  assert.deepEqual(noPrice.problems, ['CJ did not send a price.']);
  const empty = cjProductToFeedItem({}, OPTIONS);
  assert.equal(empty.item, null);
  assert.equal(empty.problems.length, 3);
});

test('zero stock is out of stock and unknown stock stays unknown', () => {
  assert.equal(cjProductToFeedItem({...sample, warehouseInventoryNum: 0}, OPTIONS).item?.stockStatus, 'out_of_stock');
  const unknown = cjProductToFeedItem({...sample, warehouseInventoryNum: undefined}, OPTIONS).item;
  assert.equal(unknown?.stockStatus, 'unknown');
  assert.equal(unknown?.externalStockQuantity, null);
});

test('non-https images are dropped and the category falls back to General', () => {
  const item = cjProductToFeedItem({...sample, bigImage: 'http://x/y.jpg', twoCategoryName: '', oneCategoryName: undefined}, OPTIONS).item;
  assert.equal(item?.imageUrl, null);
  assert.equal(item?.category, 'General');
});

test('search query uses CJ parameter names and clamps paging', () => {
  const query = new URLSearchParams(buildSearchQuery({keyword: ' bottle ', page: 5000, size: 500, countryCode: 'gb', trendingOnly: true}));
  assert.equal(query.get('keyWord'), 'bottle');
  assert.equal(query.get('page'), '1000');
  assert.equal(query.get('size'), '100');
  assert.equal(query.get('countryCode'), 'GB');
  assert.equal(query.get('isWarehouse'), 'true');
  assert.equal(query.get('productFlag'), '0');
  assert.deepEqual(query.getAll('features'), ['enable_category', 'enable_description']);
  const plain = new URLSearchParams(buildSearchQuery({}));
  assert.equal(plain.has('keyWord'), false);
  assert.equal(plain.has('productFlag'), false);
  assert.equal(plain.has('countryCode'), false);
  assert.equal(plain.has('isWarehouse'), false);
});

test('reads the product array from data.content[].productList[]', () => {
  const parsed = parseCjSearchResponse({data: {totalRecords: 7, content: [{productList: [sample]}, {productList: [{id: '2'}]}]}});
  assert.equal(parsed.products.length, 2);
  assert.equal(parsed.totalRecords, 7);
  assert.deepEqual(parseCjSearchResponse({}).products, []);
});

function fakeFetch(handlers: Record<string, () => {ok: boolean; status: number; body: unknown}>): {fetch: FetchLike; calls: Array<{url: string; headers?: Record<string, string>; body?: string}>} {
  const calls: Array<{url: string; headers?: Record<string, string>; body?: string}> = [];
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({url, headers: init?.headers, body: init?.body});
    const key = Object.keys(handlers).find((part) => url.includes(part));
    if (!key) throw new Error('unexpected ' + url);
    const out = handlers[key]();
    return {ok: out.ok, status: out.status, json: async () => out.body};
  };
  return {fetch: fetchImpl, calls};
}

test('gets a token with the key, then searches with that token; the key is only sent once, in the token call', async () => {
  const {fetch, calls} = fakeFetch({
    'getAccessToken': () => ({ok: true, status: 200, body: {result: true, data: {accessToken: 'tok-123'}}}),
    'listV2': () => ({ok: true, status: 200, body: {result: true, data: {totalRecords: 1, content: [{productList: [sample]}]}}}),
  });
  let waited = 0;
  const result = await searchCjProducts(KEY, {keyword: 'bottle'}, fetch, async () => { waited += 1; });
  assert.equal(result.products.length, 1);
  assert.equal(waited, 1, 'waits between the token call and the search (CJ allows one call a second)');
  assert.equal(calls.length, 2);
  assert.equal(JSON.parse(calls[0].body ?? '{}').apiKey, KEY);
  assert.equal(calls[1].headers?.['CJ-Access-Token'], 'tok-123');
  assert.ok(!calls[1].url.includes(KEY));
  assert.equal(calls[1].body, undefined);
});

test('errors are plain and never contain the key or a token', async () => {
  const bad = fakeFetch({'getAccessToken': () => ({ok: false, status: 401, body: {result: false, message: `bad key ${KEY}`}})});
  await assert.rejects(() => getCjAccessToken(KEY, bad.fetch), (error: unknown) => {
    assert.ok(error instanceof CjError);
    assert.doesNotMatch(error.message, new RegExp(KEY));
    assert.match(error.message, /did not accept the API key/);
    return true;
  });
  const limited = fakeFetch({'getAccessToken': () => ({ok: false, status: 429, body: {}})});
  await assert.rejects(() => getCjAccessToken(KEY, limited.fetch), (error: unknown) => error instanceof CjError && error.statusCode === 429);
  const noToken = fakeFetch({'getAccessToken': () => ({ok: true, status: 200, body: {result: true, data: {}}})});
  await assert.rejects(() => getCjAccessToken(KEY, noToken.fetch), /did not give an access token/);
});

test('the request check accepts good input and explains bad input', () => {
  const good = parseCjRequest({mode: 'import', market: 'GB', usdRate: '0.79', keyword: 'bottle', supplierId: '123e4567-e89b-12d3-a456-426614174000'});
  assert.equal(good.ok, true);
  if (good.ok) {
    assert.equal(good.value.page, 1);
    assert.equal(good.value.size, 20);
    assert.equal(good.value.usdRate, 0.79);
  }
  assert.equal(parseCjRequest(null).ok, false);
  assert.match((parseCjRequest({mode: 'preview', market: 'US', usdRate: 1}) as {error: string}).error, /UK or Nigeria/);
  assert.match((parseCjRequest({mode: 'preview', market: 'GB', usdRate: 0}) as {error: string}).error, /exchange rate/);
  assert.match((parseCjRequest({mode: 'import', market: 'GB', usdRate: 1}) as {error: string}).error, /verified supplier/);
  assert.match((parseCjRequest({mode: 'preview', market: 'GB', usdRate: 1, size: 101}) as {error: string}).error, /Results per page/);
  assert.equal(parseCjRequest({mode: 'preview', market: 'GB', usdRate: 1}).ok, true, 'preview needs no supplier');
});

test('warehouse check tries each way of asking, reports counts, and never leaks the key or token', async () => {
  const urls: string[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    urls.push(url);
    if (url.endsWith('/authentication/getAccessToken')) return {ok: true, status: 200, json: async () => ({result: true, data: {accessToken: 'TOKEN-SECRET'}})};
    if (url.endsWith('/product/globalWarehouseList')) return {ok: true, status: 200, json: async () => ({result: true, data: [{areaEn: 'China Warehouse', countryCode: 'CN'}, {areaEn: 'UK Warehouse', countryCode: 'GB'}]})};
    const query = new URL(url).searchParams;
    if (query.get('countryCode') === 'GB' && query.get('startWarehouseInventory') === '1') {
      return {ok: true, status: 200, json: async () => ({result: true, data: {totalRecords: 42, content: [{productList: [{nameEn: 'Bottle in UK'}]}]}})};
    }
    if (query.get('countryCode') === 'US') return {ok: false, status: 500, json: async () => ({result: false, message: `bad ${KEY}`})};
    return {ok: true, status: 200, json: async () => ({result: true, data: {totalRecords: 0, content: []}})};
  };
  const result = await checkCjWarehouseFilter(KEY, {keyword: 'bottle', country: 'GB'}, fetchImpl, async () => {});
  assert.deepEqual(result.warehouses, [{name: 'China Warehouse', countryCode: 'CN'}, {name: 'UK Warehouse', countryCode: 'GB'}]);
  assert.equal(result.variants.length, warehouseVariants('GB').length);
  const working = result.variants.find((v) => v.label.includes('at least 1 in stock'));
  assert.equal(working?.totalRecords, 42);
  assert.equal(working?.sample, 'Bottle in UK');
  assert.ok(result.variants.find((v) => v.label.includes('control'))?.error, 'a failing variant is reported, not thrown');
  assert.ok(urls.every((u) => !u.includes(KEY) && !u.includes('TOKEN-SECRET')), 'no key or token in any URL');
  assert.doesNotMatch(JSON.stringify(result), new RegExp(`${KEY}|TOKEN-SECRET`), 'no key or token in the result');
  const words = urls.filter((u) => u.includes('/product/listV2')).map((u) => new URL(u).searchParams.get('keyWord'));
  for (const word of BREADTH_WORDS) assert.ok(words.includes(word), `the UK filter is also tried with "${word}"`);
  assert.ok(urls.filter((u) => u.includes('/product/listV2')).every((u) => new URL(u).searchParams.get('size') === '5'), 'small samples only');
});

test('listing count is a popularity hint read safely, and the most-listed sort is only sent when asked', () => {
  assert.equal(cjListedCount({listedNum: 392}), 392);
  assert.equal(cjListedCount({listedNum: '57'}), 57);
  for (const bad of [undefined, null, -1, 1.5, 'many', '1.5', NaN]) assert.equal(cjListedCount({listedNum: bad}), null, String(bad));
  assert.equal(new URLSearchParams(buildSearchQuery({keyword: 'bottle', mostListedFirst: true})).get('orderBy'), '1');
  assert.equal(new URLSearchParams(buildSearchQuery({keyword: 'bottle'})).has('orderBy'), false);
  assert.equal(parseCjRequest({mode: 'preview', market: 'GB', usdRate: 1, mostListedFirst: true}).ok && (parseCjRequest({mode: 'preview', market: 'GB', usdRate: 1, mostListedFirst: true}) as {value: {mostListedFirst: boolean}}).value.mostListedFirst, true);
  assert.equal((parseCjRequest({mode: 'preview', market: 'GB', usdRate: 1}) as {value: {mostListedFirst: boolean}}).value.mostListedFirst, false);
  const mapped = cjProductToFeedItem({id: '1', nameEn: 'Bottle', sellPrice: 2, listedNum: 99}, {currency: 'GBP', usdRate: 0.8, rateNote: 'x'});
  assert.ok(mapped.item && !('listedCount' in mapped.item) && !('listedNum' in mapped.item), 'the count is never added to the record sent to the review queue');
});

test('descriptions from CJ show real characters, not HTML entities, and stay plain text', () => {
  const mapped = cjProductToFeedItem({id: '1', nameEn: 'Cup', sellPrice: 2, description: '<p>Not easy to Leak&amp;Anti-scald &quot;food grade&quot; it&#39;s 5 &gt; 3</p><script>x</script>&amp;lt;b&amp;gt;'}, {currency: 'GBP', usdRate: 0.8, rateNote: 'x'});
  assert.equal(mapped.item?.description, `Not easy to Leak&Anti-scald "food grade" it's 5 > 3 x &lt;b&gt;`);
});

test('CJ import requires a valid, unique selection from a preview', () => {
  const item = {externalProductId: '1001', originalUnitCost: 4};
  assert.equal(parseReviewedCjItems(undefined, 20), null);
  assert.equal(parseReviewedCjItems([item, item], 20), null);
  assert.equal(parseReviewedCjItems([item], 0), null);
  assert.equal(parseReviewedCjItems([{...item, originalUnitCost: '4'}], 20), null);
  assert.deepEqual(parseReviewedCjItems([item], 20), [item]);
});


test('CJ import keeps the exact selection when results are reordered or new products appear', () => {
  const first = {externalProductId: '1001', originalUnitCost: 4};
  const second = {externalProductId: '1002', originalUnitCost: 8};
  const added = {externalProductId: '1003', originalUnitCost: 3};
  assert.deepEqual(matchReviewedCjItems([first, second], [added, second, first]), [first, second]);
  assert.equal(matchReviewedCjItems([first, second], [added, first]), null);
  assert.equal(matchReviewedCjItems([first, second], [first, {...second, originalUnitCost: 9}]), null);
});

test('variant stock joins documented inventory by variant ID without inheriting aggregate product stock', async () => {
  const replies = [
    { data: { accessToken: 'test-token' } },
    { data: [{ vid: '1', variantKey: 'Red', variantSku: 'SKU-1', variantSellPrice: '2.45' }, { vid: '2', variantSku: 'SKU-2' }] },
    { success: true, code: 200, data: {
      inventories: [{ countryCode: 'GB', totalInventoryNum: 800 }],
      variantInventories: [{ vid: '1', inventory: [{ countryCode: 'CN', totalInventory: 4 }, { countryCode: 'GB', totalInventory: 0 }] }],
    } },
  ];
  const fetch: FetchLike = async () => ({ ok: true, status: 200, json: async () => replies.shift() });
  assert.deepEqual(await checkCjFulfilment(KEY, { action: 'variants', productId: 'product-1' }, fetch, async () => {}), {
    variants: [
      { id: '1', label: 'Red', sku: 'SKU-1', unitUsd: 2.45, warehouses: [{ country: 'CN', quantity: 4 }, { country: 'GB', quantity: 0 }] },
      { id: '2', label: 'SKU-2', sku: 'SKU-2', unitUsd: null, warehouses: [] },
    ],
  });
});

test('shipping requires fresh exact-variant stock and sends a one-unit freight estimate only', async () => {
  const calls: Array<{ url: string; body?: string }> = [];
  let stock = 0;
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, body: init?.body });
    const data = url.endsWith('getAccessToken') ? { accessToken: 'test-token' }
      : url.includes('queryByVid') ? [{ countryCode: 'CN', totalInventoryNum: stock }]
      : [{ logisticName: 'CJ Packet', logisticPrice: '4.71', logisticAging: '2-5' }, { logisticName: 'Unknown' }];
    return { ok: true, status: 200, json: async () => ({ code: 200, data }) };
  };
  const input = { action: 'quote', variantId: '1', origin: 'CN', market: 'GB' } as const;
  await assert.rejects(checkCjFulfilment(KEY, input, fetch, async () => {}), /no longer reports stock/);
  assert.equal(calls.some(call => call.url.includes('freightCalculate')), false);
  stock = 3;
  assert.deepEqual(await checkCjFulfilment(KEY, input, fetch, async () => {}), { freight: [{ name: 'CJ Packet', priceUsd: 4.71, transit: '2-5' }] });
  assert.deepEqual(JSON.parse(calls.at(-1)!.body!), { startCountryCode: 'CN', endCountryCode: 'GB', products: [{ quantity: 1, vid: '1' }] });
  assert.equal(parseCjFulfilmentRequest({ ...input, variantId: '../order' }), null);
  assert.equal(parseCjFulfilmentRequest({ ...input, market: 'US' }), null);
});
