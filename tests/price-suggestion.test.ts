import test from 'node:test';
import assert from 'node:assert/strict';
import {suggestPrice, type PriceSuggestionInput} from '../lib/cost/price-suggestion';

const base: PriceSuggestionInput = {supplierCost: '', deliveryCost: '', feePercent: '', feeFixed: '', targetMarginPercent: '', tiktokPostedPrice: ''};
const w = (p: Partial<PriceSuggestionInput>) => ({...base, ...p});

test('nothing typed lists what is missing and invents nothing', () => {
  const r = suggestPrice(base);
  assert.equal(r.status, 'empty');
  assert.equal(r.suggestedPrice, null);
  assert.deepEqual(r.missing, ['Supplier cost', 'Delivery cost (type 0 if you pay none)', 'Target margin']);
});

test('the suggested price reaches the target margin after fee and delivery', () => {
  const r = suggestPrice(w({supplierCost: '10', deliveryCost: '4', feePercent: '2.5', feeFixed: '0.2', targetMarginPercent: '30'}));
  assert.equal(r.status, 'ready');
  const price = r.suggestedPrice as number;
  const profit = price - 14 - 0.2 - price * 0.025;
  assert.ok(profit / price >= 0.3 - 1e-9);
  assert.ok((price - 0.01 - 14 - 0.2 - (price - 0.01) * 0.025) / (price - 0.01) < 0.3);
});

test('a fee and margin that add to 100% or more cannot be met', () => {
  const r = suggestPrice(w({supplierCost: '5', deliveryCost: '0', feePercent: '60', targetMarginPercent: '40'}));
  assert.equal(r.status, 'invalid');
});

test('bad numbers are refused in plain words', () => {
  assert.match(suggestPrice(w({supplierCost: 'abc'})).errors[0], /Supplier cost/);
  assert.match(suggestPrice(w({supplierCost: '1', deliveryCost: '0', targetMarginPercent: '120'})).errors[0], /below 100/);
});

test('the TikTok rule prices at posted x 1.25 and warns when it falls short or cost is not below the posted price', () => {
  const ok = suggestPrice(w({supplierCost: '8', deliveryCost: '0', feePercent: '0', feeFixed: '0', targetMarginPercent: '20', tiktokPostedPrice: '20'}));
  assert.equal(ok.tiktokPrice, 25);
  assert.equal(ok.tiktokMarginPercent, 68);
  assert.deepEqual(ok.warnings, []);
  const low = suggestPrice(w({supplierCost: '18', deliveryCost: '0', feePercent: '0', feeFixed: '0', targetMarginPercent: '40', tiktokPostedPrice: '20'}));
  assert.ok(low.warnings.some((x) => /below your 40% target/.test(x)));
  const bad = suggestPrice(w({supplierCost: '20', deliveryCost: '0', feePercent: '0', feeFixed: '0', targetMarginPercent: '10', tiktokPostedPrice: '20'}));
  assert.ok(bad.warnings.some((x) => /breaks the pricing rule/.test(x)));
});

test('an incomplete fee is flagged', () => {
  const r = suggestPrice(w({supplierCost: '5', deliveryCost: '1', targetMarginPercent: '30'}));
  assert.ok(r.warnings.some((x) => /payment fee is not fully entered/.test(x)));
});
