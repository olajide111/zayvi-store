import test from 'node:test';
import assert from 'node:assert/strict';
import {watchProduct} from '../lib/discovery/cost-watch';
import type {MarketCostSettings} from '../lib/discovery/cost-settings';

const settings: MarketCostSettings = {
  priceMultiplier: 2.5, shippingPerOrder: 2, fulfilmentPerOrder: 0.5, paymentFeePercent: 2.9, paymentFixedFee: 0.3, usdRate: 0.8,
};
const base = {savedCost: 4, liveUsdCost: 5, onSale: true as boolean | null, stockTotal: 200 as number | null, sellingPrice: 20, settings, currency: 'GBP'};

test('an unchanged cost with healthy stock and margin is ok', () => {
  const r = watchProduct(base);
  assert.equal(r.level, 'ok');
  assert.deepEqual(r.reasons, []);
  assert.equal(r.liveCost, 4);
  assert.equal(r.costChangePercent, 0);
  assert.equal(r.marginNow, r.marginBefore);
});

test('a cost rise of 5% or more is flagged to watch with the percentage', () => {
  const r = watchProduct({...base, liveUsdCost: 5.5});
  assert.equal(r.level, 'watch');
  assert.equal(r.costChangePercent, 10);
  assert.match(r.reasons[0], /up 10%/);
  assert.ok((r.marginNow ?? 0) < (r.marginBefore ?? 0));
});

test('a margin below the minimum is flagged; a loss is act now and listed first', () => {
  const low = watchProduct({...base, sellingPrice: 10, minMarginPercent: 40});
  assert.equal(low.level, 'watch');
  assert.match(low.reasons.join(' '), /below your 40% minimum/);
  const loss = watchProduct({...base, liveUsdCost: 20, sellingPrice: 12});
  assert.equal(loss.level, 'act');
  assert.match(loss.reasons[0], /loses money/);
});

test('no longer on sale or no stock is act now; very low stock is watch', () => {
  assert.equal(watchProduct({...base, onSale: false}).level, 'act');
  assert.equal(watchProduct({...base, stockTotal: 0}).level, 'act');
  const few = watchProduct({...base, stockTotal: 3});
  assert.equal(few.level, 'watch');
  assert.match(few.reasons[0], /Only 3 left/);
});

test('unknown stock and unknown status raise nothing', () => {
  const r = watchProduct({...base, stockTotal: null, onSale: null});
  assert.equal(r.level, 'ok');
});

test('without a saved cost or exchange rate it says what is missing and does not guess', () => {
  const noCost = watchProduct({...base, savedCost: null});
  assert.equal(noCost.costChangePercent, null);
  assert.equal(noCost.marginBefore, null);
  assert.notEqual(noCost.marginNow, null);
  const noRate = watchProduct({...base, settings: {...settings, usdRate: null}});
  assert.equal(noRate.liveCost, null);
  assert.equal(noRate.marginNow, null);
  assert.match(noRate.reasons.join(' '), /exchange rate/);
});

test('a cost fall is never flagged', () => {
  const r = watchProduct({...base, liveUsdCost: 4});
  assert.equal(r.level, 'ok');
  assert.equal(r.costChangePercent, -20);
});

test('with the import price in dollars recorded, a moving exchange rate is not a cost change', () => {
  // Saved cost was 4 pounds at 0.8. The rate is now 0.9 and CJ still charges 5 dollars.
  const moved = watchProduct({...base, savedCost: 4, originalUsdCost: 5, liveUsdCost: 5, settings: {...settings, usdRate: 0.9}});
  assert.equal(moved.costChangePercent, 0);
  assert.equal(moved.level, 'ok');
  // Without the dollar price the same data looks like a rise caused only by the rate.
  const guess = watchProduct({...base, savedCost: 4, liveUsdCost: 5, settings: {...settings, usdRate: 0.9}});
  assert.equal(guess.costChangePercent, 12.5);
  assert.equal(guess.level, 'watch');
});

test('a real dollar rise is flagged whatever the rate', () => {
  const r = watchProduct({...base, originalUsdCost: 5, liveUsdCost: 6});
  assert.equal(r.costChangePercent, 20);
  assert.equal(r.level, 'watch');
  assert.match(r.reasons[0], /up 20%/);
});
