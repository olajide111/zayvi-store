import test from 'node:test';
import assert from 'node:assert/strict';
import {costObservations, recordCjCostObservations} from '../lib/discovery/live/cj-cost-record';
import type {CjProductCheckOutcome} from '../lib/discovery/live/cj-product-check';

const ok = (id: string, usdCost: number | null): CjProductCheckOutcome => ({
  externalProductId: id, ok: true, check: {externalProductId: id, usdCost, onSale: true, stockTotal: 5, stockByCountry: {}},
});
const failed = (id: string): CjProductCheckOutcome => ({externalProductId: id, ok: false, message: 'x'});

test('only prices CJ returned are recorded, once per product, at most eight', () => {
  assert.deepEqual(costObservations([ok('A', 3.1), failed('B'), ok('C', null), ok('A', 9), ok('D', 0)]), [
    {externalProductId: 'A', usdUnitCost: 3.1},
    {externalProductId: 'D', usdUnitCost: 0},
  ]);
  const many = Array.from({length: 12}, (_, i) => ok(`P${i}`, 1));
  assert.equal(costObservations(many).length, 8);
});

test('impossible prices are never recorded', () => {
  assert.deepEqual(costObservations([ok('A', -1), ok('B', Number.NaN), ok('C', Infinity), ok('D', 1e9)]), []);
});

test('it posts the market, the time and the prices, and reports how many products were updated', async () => {
  type Body = {marketCode: string; observedAt: string; items: Array<{externalProductId: string}>};
  const calls: Array<{path: string; body: Body}> = [];
  const post = async (path: string, body: unknown) => {
    calls.push({path, body: body as Body});
    return {ok: true, data: {updates: [{candidateId: 'c1'}, {candidateId: 'c2'}]}};
  };
  const now = new Date('2026-12-10T17:00:00Z');
  assert.equal(await recordCjCostObservations(post, [ok('A', 3.1), ok('B', 2)], now), 2);
  assert.equal(calls[0].path, '/discovery-candidates/cj-cost-refresh');
  assert.equal(calls[0].body.marketCode, 'GB');
  assert.equal(calls[0].body.observedAt, '2026-12-10T17:00:00.000Z');
  assert.deepEqual(calls[0].body.items.map((i) => i.externalProductId), ['A', 'B']);
});

test('nothing to record means no call; a failed or throwing save returns null and never throws', async () => {
  let called = 0;
  const post = async () => { called += 1; return {ok: true, data: {updates: []}}; };
  assert.equal(await recordCjCostObservations(post, [failed('A'), ok('B', null)]), null);
  assert.equal(called, 0);
  assert.equal(await recordCjCostObservations(async () => ({ok: false}), [ok('A', 1)]), null);
  assert.equal(await recordCjCostObservations(async () => { throw new Error('down'); }, [ok('A', 1)]), null);
  assert.equal(await recordCjCostObservations(async () => ({ok: true, data: {}}), [ok('A', 1)]), null);
});
