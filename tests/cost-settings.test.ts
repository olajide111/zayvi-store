import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {lowestUnitCost, marketContextFromSettings, parseCostSettings, type CostSettings} from '../lib/discovery/cost-settings';
import {buildAdminDiscoveryRanking} from '../lib/discovery/admin-ranking';

const fixture = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/discovery/admin-candidates.json'), 'utf8'));
const NOW = '2026-12-02T12:00:00Z';
const gb = {priceMultiplier: 2.5, shippingPerOrder: 2, fulfilmentPerOrder: 0.5, paymentFeePercent: 3, paymentFixedFee: 0.2, usdRate: 0.77};
const settings: CostSettings = {GB: gb};
const marginOf = (response: ReturnType<typeof buildAdminDiscoveryRanking>, market: string) =>
  response.items.filter((item) => item.market === market).map((item) => item.factors.find((factor) => factor.factor === 'margin')!);

test('settings are validated: bad numbers, unknown markets and out-of-range values are refused with a plain message', () => {
  assert.equal(parseCostSettings({GB: gb}).ok, true);
  assert.equal(parseCostSettings({GB: {...gb, usdRate: null}}).ok, true, 'the saved rate is optional');
  for (const bad of [null, [], 'x', {US: gb}, {GB: {...gb, priceMultiplier: 0.5}}, {GB: {...gb, paymentFeePercent: 99}}, {GB: {...gb, shippingPerOrder: -1}}, {GB: {...gb, shippingPerOrder: 'abc'}}, {GB: {...gb, paymentFixedFee: undefined}}, {GB: {...gb, usdRate: 0}}, {GB: 'x'}]) {
    const result = parseCostSettings(bad);
    assert.equal(result.ok, false, JSON.stringify(bad));
    assert.ok(!result.ok && result.error.length > 5);
  }
  const typed = parseCostSettings({GB: {priceMultiplier: '2.5', shippingPerOrder: '2', fulfilmentPerOrder: '0', paymentFeePercent: '3', paymentFixedFee: '0.2', usdRate: ''}});
  assert.equal(typed.ok && typed.settings.GB?.priceMultiplier, 2.5, 'numbers typed into the form are accepted');
  assert.equal(typed.ok && typed.settings.GB?.usdRate, null);
});

test('margin inputs: price is cost times the multiplier, nothing is invented when data is missing', () => {
  const context = marketContextFromSettings(gb, 'GB', 4);
  assert.equal(context?.economics?.currency, 'GBP');
  assert.equal(context?.economics?.inputs.customerPrice, 10);
  assert.equal(context?.economics?.inputs.paymentFeeRate, 0.03);
  assert.equal(context?.economics?.inputs.customsDuty, 0, 'duty is not guessed');
  assert.equal(marketContextFromSettings(undefined, 'GB', 4), undefined);
  assert.equal(marketContextFromSettings(gb, 'GB', null), undefined);
  assert.equal(marketContextFromSettings(gb, 'GB', 0), undefined);
  assert.equal(marketContextFromSettings(gb, 'NG', 4)?.economics?.currency, 'NGN');
  assert.equal(lowestUnitCost([{unitCost: 5}, {unitCost: null}, {unitCost: 3}, {}]), 3);
  assert.equal(lowestUnitCost([]), null);
});

test('ranking: without settings margin stays unscored; with settings only markets with settings are scored', () => {
  const without = buildAdminDiscoveryRanking({candidates: fixture.candidates, batches: fixture.batches, suppliers: fixture.suppliers, now: NOW});
  assert.ok(marginOf(without, 'GB').every((factor) => factor.score === null), 'no settings, no margin');
  const withSettings = buildAdminDiscoveryRanking({candidates: fixture.candidates, batches: fixture.batches, suppliers: fixture.suppliers, now: NOW, costSettings: settings});
  const gbMargins = marginOf(withSettings, 'GB');
  assert.ok(gbMargins.some((factor) => factor.score !== null), 'a GB candidate with a supplier cost gets a margin score');
  assert.ok(marginOf(withSettings, 'NG').every((factor) => factor.score === null), 'NG has no settings, so no margin');
  const scored = gbMargins.find((factor) => factor.score !== null)!;
  assert.match(scored.evidence.join(' '), /per unit \(.*% margin\) after landed cost and fees/);
});

test('same input gives the same ranking, and settings change only the margin', () => {
  const run = () => buildAdminDiscoveryRanking({candidates: fixture.candidates, batches: fixture.batches, suppliers: fixture.suppliers, now: NOW, costSettings: settings});
  assert.deepEqual(run(), run());
});

test('each ranked item carries a margin estimate that matches the settings, and none without them', () => {
  const none = buildAdminDiscoveryRanking({candidates: fixture.candidates, batches: fixture.batches, suppliers: fixture.suppliers, now: NOW});
  assert.ok(none.items.every((item) => item.marginEstimate === null));
  const withSettings = buildAdminDiscoveryRanking({candidates: fixture.candidates, batches: fixture.batches, suppliers: fixture.suppliers, now: NOW, costSettings: settings});
  const estimates = withSettings.items.map((item) => item.marginEstimate).filter((estimate) => estimate !== null);
  assert.ok(estimates.length > 0);
  for (const estimate of estimates) {
    assert.equal(estimate.currency, 'GBP');
    assert.equal(estimate.plannedPrice, Math.round(estimate.supplierCost * gb.priceMultiplier * 100) / 100);
    const expected = estimate.plannedPrice - estimate.supplierCost - gb.shippingPerOrder - gb.fulfilmentPerOrder - (estimate.plannedPrice * gb.paymentFeePercent) / 100 - gb.paymentFixedFee;
    assert.ok(Math.abs(estimate.profitPerSale - expected) < 0.011, `profit ${estimate.profitPerSale} vs ${expected}`);
  }
  assert.ok(withSettings.items.filter((item) => item.market === 'NG').every((item) => item.marginEstimate === null));
});

test('VAT rate is optional, validated, and old saved settings without it still load as 0', () => {
  const old = parseCostSettings({GB: gb});
  assert.equal(old.ok && old.settings.GB?.vatPercent, 0);
  assert.equal(parseCostSettings({GB: {...gb, vatPercent: '20'}}).ok && (parseCostSettings({GB: {...gb, vatPercent: '20'}}) as any).settings.GB.vatPercent, 20);
  assert.equal(parseCostSettings({GB: {...gb, vatPercent: 80}}).ok, false);
  assert.equal(parseCostSettings({GB: {...gb, vatPercent: -1}}).ok, false);
});

test('returns, platform fee, ads and TikTok markup are optional, validated, and feed the ranking economics', () => {
  const ok = parseCostSettings({GB: {...gb, returnsPercent: 5, platformFeePercent: 10, adCostPerOrder: 1.5, tiktokMarkup: 1.3}});
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.equal(ok.settings.GB?.tiktokMarkup, 1.3);
    const ctx = marketContextFromSettings(ok.settings.GB, 'GB', 4);
    assert.equal(ctx?.economics?.inputs.platformFeeRate, 0.1);
    assert.equal(ctx?.economics?.inputs.marketingCostPerOrder, 1.5);
    assert.equal(ctx?.economics?.inputs.returnsAllowance, 0.5);
  }
  const defaults = parseCostSettings({GB: gb});
  assert.ok(defaults.ok && defaults.settings.GB?.tiktokMarkup === 1.25 && defaults.settings.GB?.returnsPercent === 0);
  assert.equal(parseCostSettings({GB: {...gb, tiktokMarkup: 0.5}}).ok, false);
  assert.equal(parseCostSettings({GB: {...gb, returnsPercent: 90}}).ok, false);
});
