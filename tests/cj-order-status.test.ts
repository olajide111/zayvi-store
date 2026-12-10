import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanCjOrderId, getCjOrderStatus, parseCjOrderDetail, trackingObservation} from '../lib/discovery/live/cj-order-status';

const shipped = {result: true, data: {orderId: '210711100018043276', orderStatus: 'SHIPPED', trackNumber: 'CJ123456789GB', logisticName: 'CJPacket Ordinary', trackingUrl: 'https://track.example.com/CJ123456789GB'}};

test('a shipped order gives status, carrier, tracking number and link, ready to record', () => {
  const s = parseCjOrderDetail(shipped, 'x');
  assert.ok(s);
  assert.equal(s.status, 'SHIPPED');
  assert.equal(s.statusLabel, 'Shipped, on its way');
  assert.equal(s.trackingNumber, 'CJ123456789GB');
  assert.equal(s.carrier, 'CJPacket Ordinary');
  assert.equal(s.trackingUrl, 'https://track.example.com/CJ123456789GB');
  assert.equal(s.readyToRecord, true);
});

test('unpaid, paid-and-waiting and cancelled orders are not ready to record', () => {
  const unpaid = parseCjOrderDetail({data: {orderStatus: 'UNPAID'}}, 'a');
  assert.equal(unpaid?.readyToRecord, false);
  assert.match(unpaid?.statusLabel ?? '', /not paid/);
  const waiting = parseCjOrderDetail({data: {orderStatus: 'UNSHIPPED', subStatus: 'PROCESSING'}}, 'a');
  assert.match(waiting?.statusLabel ?? '', /preparing/);
  assert.equal(waiting?.readyToRecord, false);
  assert.equal(parseCjOrderDetail({data: {orderStatus: 'CANCELLED'}}, 'a')?.readyToRecord, false);
});

test('shipped without a tracking number is not ready; delivered with one is', () => {
  assert.equal(parseCjOrderDetail({data: {orderStatus: 'SHIPPED'}}, 'a')?.readyToRecord, false);
  assert.equal(parseCjOrderDetail({data: {orderStatus: 'DELIVERED', trackNumber: 'T1'}}, 'a')?.readyToRecord, true);
});

test('unknown status words are shown plainly; junk or missing data returns nothing', () => {
  assert.equal(parseCjOrderDetail({data: {orderStatus: 'ON_HOLD'}}, 'a')?.statusLabel, 'CJ status: ON_HOLD');
  assert.equal(parseCjOrderDetail({}, 'a'), null);
  assert.equal(parseCjOrderDetail({data: {}}, 'a'), null);
  assert.equal(parseCjOrderDetail({data: {orderStatus: '<script>'}}, 'a'), null);
});

test('text from CJ is cleaned and tracking links must be https without credentials', () => {
  const s = parseCjOrderDetail({data: {orderStatus: 'SHIPPED', trackNumber: ' T<b>1 ', logisticName: 'Car\u0000rier', trackingUrl: 'http://insecure.example.com/x'}}, 'a');
  assert.ok(s);
  assert.doesNotMatch(s.trackingNumber ?? '', /[<>]/);
  assert.doesNotMatch(s.carrier ?? '', /\u0000/);
  assert.equal(s.trackingUrl, null);
  assert.equal(parseCjOrderDetail({data: {orderStatus: 'SHIPPED', trackNumber: 'T', trackingUrl: 'https://u:p@example.com/x'}}, 'a')?.trackingUrl, null);
  assert.equal(parseCjOrderDetail({data: {orderStatus: 'SHIPPED', trackNumber: 'x'.repeat(500)}}, 'a')?.trackingNumber?.length, 180);
});

test('the CJ order number must be a short plain id', () => {
  assert.equal(cleanCjOrderId(' 210711100018043276 '), '210711100018043276');
  assert.equal(cleanCjOrderId('ZV-1001_a'), 'ZV-1001_a');
  for (const bad of ['', 'a b', '1;DROP', '../x', 'x'.repeat(65), 12345, null, undefined]) assert.equal(cleanCjOrderId(bad), null);
});

test('the lookup gets a token, then reads the order with a GET and never leaks the key', async () => {
  const calls: Array<{url: string; method?: string; headers?: Record<string, string>; body?: string}> = [];
  const fake = async (url: string, init?: any) => {
    calls.push({url, method: init?.method, headers: init?.headers, body: init?.body});
    const json = url.includes('getAccessToken') ? {result: true, data: {accessToken: 'tok-1'}} : shipped;
    return {ok: true, status: 200, json: async () => json};
  };
  const result = await getCjOrderStatus('SECRET-KEY', '2107 11', fake as any, async () => {}).catch((e) => e);
  assert.ok(result instanceof Error || result.status);
  const ok = await getCjOrderStatus('SECRET-KEY', '210711100018043276', fake as any, async () => {});
  assert.equal(ok.trackingNumber, 'CJ123456789GB');
  const read = calls.filter((c) => c.url.includes('getOrderDetail')).pop();
  assert.ok(read);
  assert.equal(read.method, 'GET');
  assert.equal(read.headers?.['CJ-Access-Token'], 'tok-1');
  assert.match(read.url, /orderId=210711100018043276$/);
  assert.doesNotMatch(JSON.stringify(ok), /SECRET-KEY|tok-1/);
});

test('an order CJ cannot find gives a plain not-found error', async () => {
  const fake = async (url: string) => ({ok: true, status: 200, json: async () => (url.includes('getAccessToken') ? {result: true, data: {accessToken: 't'}} : {result: true, data: null})});
  await assert.rejects(() => getCjOrderStatus('k', 'ZV-1', fake as any, async () => {}), /did not find that order/);
});

test('only a shipped or delivered order with a tracking number becomes a recordable observation', () => {
  const now = new Date('2026-12-10T17:30:00Z');
  const shipped = parseCjOrderDetail({data: {orderStatus: 'SHIPPED', trackNumber: 'CJ1GB', logisticName: 'CJPacket'}}, 'a');
  assert.ok(shipped);
  assert.deepEqual(trackingObservation(shipped, now), {status: 'SHIPPED', observedAt: '2026-12-10T17:30:00.000Z', carrier: 'CJPacket', trackingNumber: 'CJ1GB'});
  const delivered = parseCjOrderDetail({data: {orderStatus: 'DELIVERED', trackNumber: 'CJ1GB'}}, 'a');
  assert.equal(trackingObservation(delivered!, now)?.status, 'DELIVERED');
  assert.equal(trackingObservation(delivered!, now)?.carrier, null);
  for (const raw of [{orderStatus: 'UNPAID'}, {orderStatus: 'UNSHIPPED', trackNumber: 'T1'}, {orderStatus: 'CANCELLED', trackNumber: 'T1'}, {orderStatus: 'SHIPPED'}]) {
    assert.equal(trackingObservation(parseCjOrderDetail({data: raw}, 'a')!, now), null, JSON.stringify(raw));
  }
});
