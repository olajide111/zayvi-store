import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanCjCreateOrder, createCjOrder, parseCjCreateResponse} from '../lib/discovery/live/cj-order-create';

const good = {
  orderNumber: 'ZV-1001', shippingCountryCode: 'GB', shippingCountry: 'United Kingdom', shippingProvince: 'Greater London',
  shippingCity: 'London', shippingAddress: '1 High Street', shippingZip: 'N1 1AA', shippingCustomerName: 'Ada Obi',
  logisticName: 'CJPacket Ordinary', fromCountryCode: 'gb', products: [{sku: 'CJ-SKU-1', quantity: 2}],
};

test('a complete order is accepted and the origin country is upper-cased', () => {
  const r = cleanCjCreateOrder(good);
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.order.fromCountryCode, 'GB');
});

test('an order is a sandbox order unless isSandbox is exactly 0', () => {
  for (const value of [undefined, 1, true, '0', null]) {
    const r = cleanCjCreateOrder({...good, isSandbox: value});
    assert.ok(r.ok && r.order.isSandbox === 1);
  }
  const real = cleanCjCreateOrder({...good, isSandbox: 0});
  assert.ok(real.ok && real.order.isSandbox === 0);
});

test('bad input is refused in plain words and extra fields are dropped', () => {
  assert.match((cleanCjCreateOrder({...good, orderNumber: 'a b'}) as {error: string}).error, /order number/);
  assert.match((cleanCjCreateOrder({...good, shippingCountryCode: 'FR'}) as {error: string}).error, /UK, US and Nigeria/);
  assert.match((cleanCjCreateOrder({...good, shippingCity: ''}) as {error: string}).error, /shippingCity/);
  assert.match((cleanCjCreateOrder({...good, products: []}) as {error: string}).error, /1 and 20/);
  assert.match((cleanCjCreateOrder({...good, products: [{sku: 'x', quantity: 0}]}) as {error: string}).error, /quantity/);
  assert.match((cleanCjCreateOrder({...good, shippingAddress: '<b>x</b>'}) as {error: string}).error, /shippingAddress/);
  const r = cleanCjCreateOrder({...good, payType: 2, evil: 'x'});
  assert.ok(r.ok && !('payType' in r.order) && !('evil' in r.order));
});

test('CJ replies are read defensively', () => {
  assert.deepEqual(parseCjCreateResponse({result: true, code: 200, data: {orderId: '210711100018043276', shipmentOrderId: 'S1'}}, true),
    {cjOrderId: '210711100018043276', sandbox: true, shipmentOrderId: 'S1'});
  assert.equal(parseCjCreateResponse({result: false, data: {orderId: '1'}}, true), null);
  assert.equal(parseCjCreateResponse({code: 1600100, data: null}, true), null);
  assert.equal(parseCjCreateResponse({result: true, data: {orderId: '<x>'}}, true), null);
});

test('creating an order always sends payType 3 and never calls a pay endpoint', async () => {
  const calls: {url: string; body?: string}[] = [];
  const fetchImpl = (async (url: string, init?: {body?: string}) => {
    calls.push({url, body: init?.body});
    const json = url.includes('getAccessToken') ? {data: {accessToken: 't'}} : {result: true, code: 200, data: {orderId: '99'}};
    return {status: 200, ok: true, json: async () => json};
  }) as never;
  const r = cleanCjCreateOrder({...good, payType: 2});
  assert.ok(r.ok);
  if (!r.ok) return;
  const created = await createCjOrder('key', r.order, fetchImpl);
  assert.equal(created.cjOrderId, '99');
  assert.equal(calls.length, 2);
  assert.ok(calls[1].url.endsWith('/shopping/order/createOrderV2'));
  assert.equal(JSON.parse(calls[1].body!).payType, 3);
  assert.ok(!calls.some(c => /pay/i.test(c.url.replace('getAccessToken', ''))));
});

test('a refusal from CJ becomes a plain error that never echoes the key', async () => {
  const fetchImpl = (async (url: string) => ({status: 200, ok: true, json: async () => url.includes('getAccessToken') ? {data: {accessToken: 't'}} : {result: false, code: 1600100, message: 'Param error', data: null}})) as never;
  const r = cleanCjCreateOrder(good);
  assert.ok(r.ok);
  if (r.ok) await assert.rejects(() => createCjOrder('key', r.order, fetchImpl), (e: Error) => e.name === 'CjError' && !e.message.includes('key'));
});
