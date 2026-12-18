import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildPrintfulDraftBody, checkPrintfulConnection, cleanPrintfulDraft, createPrintfulDraft, getPrintfulDraftReview, getPrintfulOrder, parsePrintfulOrder, parsePrintfulOrderView, type PrintfulFetch} from '../lib/printful/printful';

const good = {
  externalId: 'ZV-2001',
  recipient: {name: 'Ada Obi', address1: '1 High Street', city: 'London', countryCode: 'gb', zip: 'N1 1AA', email: 'ada@example.com'},
  items: [{variantId: 4012, quantity: 1, fileUrl: 'https://example.com/design.png'}],
};

const linkedDraft = {
  id: 42,
  external_id: "ZV-2001",
  status: "draft",
  recipient: { name: "QA Recipient", address1: "1 Test Street", city: "London", zip: "N1 1AA", country_code: "GB", email: "private@example.com", phone: "private" },
  items: [{
    name: "Dad cap", variant_id: 7856, quantity: 1,
    product: { name: "Dad cap (Light Blue / One size)" },
    files: [
      { type: "front_dtf_hat", status: "ok", filename: "mark.png", preview_url: "https://files.cdn.printful.com/mark.png", url: "https://storage.example.com/source.png" },
      { type: "preview", status: "ok", preview_url: "https://user:pass@files.cdn.printful.com/mockup.png" },
    ],
  }],
  costs: { currency: "GBP", subtotal: "10.00", shipping: "3.00", vat: "2.60", tax: "", total: "15.60" },
  retail_costs: { currency: "GBP", total: "35.95" },
};

test("linked draft review issues one GET and shows the Printful item, address and supplier cost", async () => {
  const calls: Parameters<PrintfulFetch>[] = [];
  const fetchImpl: PrintfulFetch = async (...args) => {
    calls.push(args);
    return { ok: true, status: 200, json: async () => ({ result: linkedDraft }) };
  };
  const review = await getPrintfulDraftReview("server-token", 42, ["ZV-2001", "zv-stable-key"], fetchImpl);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "https://api.printful.com/orders/42");
  assert.equal(calls[0][1]?.method, "GET");
  assert.equal(calls[0][1]?.body, undefined);
  assert.equal(review.items[0].name, "Dad cap (Light Blue / One size)");
  assert.equal(review.items[0].variantId, 7856);
  assert.equal(review.items[0].files[1].previewUrl, null);
  assert.deepEqual(review.recipient, { name: "QA Recipient", line1: "1 Test Street", line2: "", city: "London", postcode: "N1 1AA", countryCode: "GB" });
  assert.equal(review.costs?.total, 15.6);
  assert.equal(review.costs?.tax, null);
  assert.doesNotMatch(JSON.stringify(review), /private|server-token|source\.png|35\.95/);
});

test("review requires the linked ID, an expected reference and draft status, and leaves missing costs unknown", async () => {
  const read = (overrides: Partial<typeof linkedDraft>): PrintfulFetch => async () =>
    ({ ok: true, status: 200, json: async () => ({ result: { ...linkedDraft, ...overrides } }) });

  for (const draft of [{ id: 41 }, { external_id: "different" }, { status: "pending" }]) {
    await assert.rejects(getPrintfulDraftReview("token", 42, ["ZV-2001"], read(draft)), { name: "PrintfulError", statusCode: 409 });
  }
  const review = await getPrintfulDraftReview("token", 42, ["zv-stable-key"], read({
    external_id: "zv-stable-key",
    costs: { ...linkedDraft.costs, total: "" },
  }));
  assert.equal(review.costs, null);
});

test('a complete order is accepted and the country is upper-cased', () => {
  const r = cleanPrintfulDraft(good);
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.order.recipient.countryCode, 'GB');
});

test('bad input is refused in plain words', () => {
  assert.match((cleanPrintfulDraft({...good, externalId: 'a b'}) as {error: string}).error, /reference/);
  assert.match((cleanPrintfulDraft({...good, recipient: {...good.recipient, countryCode: 'FR'}}) as {error: string}).error, /UK, US and Nigeria/);
  assert.match((cleanPrintfulDraft({...good, recipient: {...good.recipient, city: ''}}) as {error: string}).error, /city/);
  assert.match((cleanPrintfulDraft({...good, recipient: {...good.recipient, countryCode: 'US'}}) as {error: string}).error, /state code/);
  assert.match((cleanPrintfulDraft({...good, items: []}) as {error: string}).error, /1 and 20/);
  assert.match((cleanPrintfulDraft({...good, items: [{variantId: 1, quantity: 0, fileUrl: 'https://x.co/a.png'}]}) as {error: string}).error, /quantity/);
  assert.match((cleanPrintfulDraft({...good, items: [{variantId: 1, quantity: 1, fileUrl: 'http://x.co/a.png'}]}) as {error: string}).error, /https/);
  assert.match((cleanPrintfulDraft({...good, items: [{variantId: 1, quantity: 1, fileUrl: 'https://u:p@x.co/a.png'}]}) as {error: string}).error, /https/);
  assert.match((cleanPrintfulDraft({...good, recipient: {...good.recipient, address1: '<b>x</b>'}}) as {error: string}).error, /address1/);
});

test('the request body never contains confirm, and extra fields are dropped', () => {
  const r = cleanPrintfulDraft({...good, confirm: true, evil: 'x', recipient: {...good.recipient, confirm: true}});
  assert.ok(r.ok);
  if (!r.ok) return;
  const body = buildPrintfulDraftBody(r.order);
  assert.equal(JSON.stringify(body).includes('confirm'), false);
  assert.equal('evil' in body, false);
  assert.equal(body.items[0].variant_id, 4012);
});

test('Printful replies are read defensively', () => {
  assert.deepEqual(parsePrintfulOrder({code: 200, result: {id: 123456, status: 'draft'}}), {printfulOrderId: 123456, status: 'draft'});
  assert.equal(parsePrintfulOrder({code: 400, result: {id: 1}}), null);
  assert.equal(parsePrintfulOrder({code: 200, result: {id: 'x'}}), null);
});

test('a draft is created with a bearer token and never to a confirm address', async () => {
  const calls: {url: string; method?: string; auth?: string; body?: string}[] = [];
  const fakeFetch = async (url: string, init?: {method?: string; headers?: Record<string, string>; body?: string}) => {
    calls.push({url, method: init?.method, auth: init?.headers?.Authorization, body: init?.body});
    return {ok: true, status: 200, json: async () => ({code: 200, result: {id: 77, status: 'draft'}})};
  };
  const r = cleanPrintfulDraft(good);
  assert.ok(r.ok);
  if (!r.ok) return;
  const made = await createPrintfulDraft('secret-token', r.order, fakeFetch);
  assert.deepEqual(made, {printfulOrderId: 77, status: 'draft'});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.printful.com/orders');
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].auth, 'Bearer secret-token');
  assert.equal(calls[0].url.includes('confirm'), false);
});

test('errors never repeat the token', async () => {
  const fakeFetch = async () => ({ok: false, status: 401, json: async () => ({error: {message: 'Invalid token'}})});
  await assert.rejects(() => checkPrintfulConnection('secret-token', fakeFetch), (e: Error) => e.name === 'PrintfulError' && !e.message.includes('secret-token'));
});

test('the connector has no confirm or pay function and the routes never return the token', () => {
  const lib = readFileSync('lib/printful/printful.ts', 'utf8');
  assert.equal(/confirm\s*[:=(]|\/confirm|payBalance/i.test(lib.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/`[^`]*`/g, '')) , false);
  for (const f of ['app/api/admin/printful/status/route.ts', 'app/api/admin/printful/create-draft/route.ts', 'app/api/admin/printful/order/route.ts']) {
    const src = readFileSync(f, 'utf8');
    assert.match(src, /hasAdminSession/);
    assert.equal(/json\([^)]*token/i.test(src.replace(/process\.env\.PRINTFUL_API_TOKEN/g, '')), false);
  }
});

test('looking up an order is a read-only GET and keeps only the review fields', async () => {
  const calls: Array<{url: string; method?: string}> = [];
  const fakeFetch = async (url: string, init?: {method?: string}) => { calls.push({url, method: init?.method}); return {ok: true, status: 200, json: async () => ({result: {id: 55, status: 'draft', external_id: 'ZV-1', secret: 'x', items: [{variant_id: 4012, name: 'Tee', quantity: 1, files: [{type: 'default', status: 'ok', filename: 'a.png', preview_url: 'https://files.example/p.png', position: {area_width: 1800, area_height: 2400, width: 1200, height: 1200, top: 300, left: 300}}]}]}})}; };
  const view = await getPrintfulOrder('tok', 55, fakeFetch);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.endsWith('/orders/55'));
  assert.ok(!calls[0].method || calls[0].method === 'GET');
  assert.equal(view.items[0].files[0].position?.width, 1200);
  assert.equal(JSON.stringify(view).includes('secret'), false);
  assert.equal(parsePrintfulOrderView({result: {}}), null);
  await assert.rejects(() => getPrintfulOrder('tok', 0, fakeFetch));
});

test('print area is a whitelist: default adds no type, a real area adds its type, anything else is refused', () => {
  const plain = cleanPrintfulDraft(good);
  assert.ok(plain.ok);
  if (plain.ok) assert.equal(JSON.stringify(buildPrintfulDraftBody(plain.order)).includes('"type"'), false);
  const back = cleanPrintfulDraft({...good, items: [{...good.items[0], placement: 'back'}]});
  assert.ok(back.ok);
  if (back.ok) assert.deepEqual(buildPrintfulDraftBody(back.order).items[0].files, [{type: 'back', url: 'https://example.com/design.png'}]);
  const dflt = cleanPrintfulDraft({...good, items: [{...good.items[0], placement: 'default'}]});
  assert.ok(dflt.ok);
  if (dflt.ok) assert.equal(JSON.stringify(buildPrintfulDraftBody(dflt.order)).includes('"type"'), false);
  assert.match((cleanPrintfulDraft({...good, items: [{...good.items[0], placement: 'sleeve; drop'}]}) as {error: string}).error, /print area/);
  assert.equal(JSON.stringify(buildPrintfulDraftBody({...(back.ok ? back.order : good as never)})).includes('confirm'), false);
});
