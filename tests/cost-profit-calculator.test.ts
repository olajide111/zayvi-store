import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateProfit, rateSourceNote, templateRateFor, PROFIT_PROVIDER_KEYS, type ProfitInput} from '../lib/cost/profit-calculator';

const base: ProfitInput = {market: 'GB', sellingPrice: '', supplierCost: '', deliveryCost: '', providerKey: 'stripe', feePercent: '', feeFixed: ''};
const withInput = (patch: Partial<ProfitInput>): ProfitInput => ({...base, ...patch});

test('no inputs gives an empty result that lists what is missing and invents nothing', () => {
  const result = calculateProfit(base);
  assert.equal(result.status, 'empty');
  assert.equal(result.profit, null);
  assert.equal(result.fee, null);
  assert.deepEqual(result.missing, ['Selling price', 'Supplier cost', 'Delivery cost (type 0 if you pay none)']);
});

test('template rates are blank, so the owner must type a rate', () => {
  for (const key of PROFIT_PROVIDER_KEYS) for (const market of ['GB', 'NG'] as const) {
    const rate = templateRateFor(key, market);
    assert.equal(rate?.percent, null);
    assert.equal(rate?.fixed, null);
    assert.match(rateSourceNote(key, market), /holds no rate/);
  }
  const result = calculateProfit(withInput({sellingPrice: '20', supplierCost: '8', deliveryCost: '3'}));
  assert.equal(result.status, 'ready');
  assert.equal(result.feeRateComplete, false);
  assert.deepEqual(result.missing, ['fee percentage', 'fixed fee per payment']);
  assert.equal(result.profit, 9);
  assert.match(result.breakEvenNote, /real break-even price is higher/);
});

test('fee, profit, margin and break-even use the typed rate (test figures only)', () => {
  const result = calculateProfit(withInput({sellingPrice: '20', supplierCost: '8', deliveryCost: '3', feePercent: '2.5', feeFixed: '0.2'}));
  assert.equal(result.status, 'ready');
  assert.equal(result.fee, 0.7);
  assert.equal(result.profit, 8.3);
  assert.equal(result.marginPercent, 41.5);
  assert.equal(result.feeRateComplete, true);
  assert.equal(result.breakEvenPrice, 11.49);
  const atBreakEven = calculateProfit(withInput({sellingPrice: '11.49', supplierCost: '8', deliveryCost: '3', feePercent: '2.5', feeFixed: '0.2'}));
  assert.ok(Math.abs(atBreakEven.profit as number) <= 0.01);
});

test('markets stay in their own currency and a loss is reported', () => {
  const ng = calculateProfit(withInput({market: 'NG', sellingPrice: '5,000', supplierCost: '4000', deliveryCost: '1500', feePercent: '1.5', feeFixed: '0'}));
  assert.equal(ng.currency, 'NGN');
  assert.equal(ng.fee, 75);
  assert.equal(ng.profit, -575);
  assert.equal(calculateProfit(base).currency, 'GBP');
});

test('invalid entries are reported, never calculated', () => {
  assert.equal(calculateProfit(withInput({sellingPrice: '-5', supplierCost: '1', deliveryCost: '0'})).status, 'invalid');
  assert.equal(calculateProfit(withInput({sellingPrice: 'abc', supplierCost: '1', deliveryCost: '0'})).status, 'invalid');
  const high = calculateProfit(withInput({sellingPrice: '10', supplierCost: '1', deliveryCost: '0', feePercent: '100'}));
  assert.equal(high.status, 'invalid');
  assert.match(high.errors.join(' '), /below 100/);
  assert.equal(calculateProfit(withInput({providerKey: 'nope'})).status, 'invalid');
});
