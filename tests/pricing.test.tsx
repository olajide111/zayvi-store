import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
import {priceBreakdown, priceForMargin, priceForProfit, pricingInputsFor, tiktokRulePrice, tiktokRuleProblems} from '../lib/discovery/pricing';
import {buildApproveForm} from '../components/admin/approve-form';
import ProfitSummary from '../components/admin/ProfitSummary';

const settings = {priceMultiplier: 2.5, shippingPerOrder: 3, fulfilmentPerOrder: 0, paymentFeePercent: 1.5, paymentFixedFee: 0.2, usdRate: 0.77};
const gbp = pricingInputsFor(settings, 2.53, 'GBP');
const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

test('profit at a price: every cost is taken off and the numbers add up', () => {
  const result = priceBreakdown(gbp, 7.99);
  assert.equal(result.paymentFee, 0.32);
  assert.equal(result.profit, 2.14);
  assert.equal(result.marginPercent, 26.8);
  assert.ok(Math.abs(result.price - result.cost - result.shipping - result.packing - result.paymentFee - result.profit) < 0.011);
  assert.equal(priceBreakdown(gbp, 3.79).profit < 0, true, 'the old cost x 1.5 price would lose money');
  assert.equal(priceBreakdown(gbp, 0).marginPercent, 0, 'no divide by zero');
});

test('break-even is the lowest price with no loss', () => {
  const be = priceBreakdown(gbp, 8).breakEven as number;
  assert.equal(be, 5.82);
  assert.ok(priceBreakdown(gbp, be).profit >= -0.01);
  assert.ok(priceBreakdown(gbp, be - 0.02).profit < 0);
});

test('working back from the profit or margin you want gives a price that meets it, rounded up', () => {
  for (const wanted of [0.5, 1, 2.14, 3.5, 10]) {
    const price = priceForProfit(gbp, wanted) as number;
    const profit = priceBreakdown(gbp, price).profit;
    assert.ok(profit >= wanted - 0.005 && profit < wanted + 0.02, `profit ${wanted}: price ${price} gives ${profit}`);
  }
  for (const wanted of [10, 25, 40, 60]) {
    const price = priceForMargin(gbp, wanted) as number;
    const margin = priceBreakdown(gbp, price).marginPercent;
    assert.ok(margin >= wanted - 0.2 && margin < wanted + 0.6, `margin ${wanted}: price ${price} gives ${margin}`);
  }
  assert.equal(priceForMargin(gbp, 99), null, 'an impossible margin gives no price');
  assert.equal(priceForMargin(gbp, -5), null);
  assert.equal(priceForProfit(gbp, NaN), null);
  assert.equal(priceForProfit({...gbp, feePercent: 100}, 1), null);
});

test('naira prices are whole numbers', () => {
  const ngn = pricingInputsFor({...settings, shippingPerOrder: 1500, fulfilmentPerOrder: 200, paymentFeePercent: 1.5, paymentFixedFee: 100}, 4000, 'NGN');
  const price = priceForProfit(ngn, 2000) as number;
  assert.equal(Number.isInteger(price), true);
  assert.ok(priceBreakdown(ngn, price).profit >= 1999);
});

test('summary shows each line, flags a loss, and says what it leaves out', () => {
  const good = renderToStaticMarkup(<ProfitSummary breakdown={priceBreakdown(gbp, 7.99)} currency="GBP" settingsLine="Uses your Cost settings." />);
  for (const text of ['You charge the customer', '£7.99', 'Supplier cost', '-£2.53', 'Shipping you pay', '-£3.00', 'Payment fee', '-£0.32', 'You keep per sale', '£2.14 (26.8%)', 'Lowest price that does not lose money: £5.82', 'VAT is not included. Customs duty is not included. Returns, platform fee and ads are counted only if set in Cost settings']) assert.ok(good.includes(text), text);
  assert.doesNotMatch(good, /loses money on every sale/);
  const bad = renderToStaticMarkup(<ProfitSummary breakdown={priceBreakdown(gbp, 3.79)} currency="GBP" settingsLine="x" />);
  assert.match(bad, /role="alert"[^>]*>This price loses money on every sale/);
  assert.match(bad, /-£2\.\d\d \(-/);
  assert.match(renderToStaticMarkup(<ProfitSummary breakdown={null} currency="GBP" settingsLine="" />), /Type a price/);
});

const form = (settingsOn = true, cost: number | null = 2.53) =>
  buildApproveForm({name: 'Silicone folding water bottle', currency: 'GBP', unitCost: cost, settings: settingsOn ? settings : undefined, isPossibleDuplicate: false});
const initial = (request: ReturnType<typeof form>) => Object.fromEntries(request.fields.map((field) => [field.name, field.initial ?? '']));

test('approve pop-up: starts at your planned multiple, with the profit and margin already worked out', () => {
  const request = form();
  const values = initial(request);
  assert.equal(values.price, '6.32'); // 2.53 x 2.5 = 6.325, rounded by the computer to 6.32
  assert.deepEqual(request.fields.map((field) => field.name), ['price', 'profit', 'margin', 'tiktok', 'competitor', 'note']);
  assert.equal(values.profit, '0.5');
  assert.match(request.detail ?? '', /pending review\. It is not published/);
});

test('approve pop-up: typing the price, the profit or the margin fills in the other two', () => {
  const request = form();
  const derive = request.derive!;
  const fromPrice = derive('price', {...initial(request), price: '7.99'})!;
  assert.deepEqual([fromPrice.profit, fromPrice.margin, fromPrice.price], ['2.14', '26.8', undefined]);
  const fromProfit = derive('profit', {...initial(request), profit: '3.5'})!;
  const priceFromProfit = Number(fromProfit.price);
  assert.ok(priceBreakdown(gbp, priceFromProfit).profit >= 3.495, 'meets the profit you asked for');
  assert.equal(fromProfit.profit, undefined, 'the box you are typing in is left alone');
  const fromMargin = derive('margin', {...initial(request), margin: '40'})!;
  assert.ok(priceBreakdown(gbp, Number(fromMargin.price)).marginPercent >= 39.8);
  for (const [name, value] of [['price', ''], ['profit', 'abc'], ['margin', '99'], ['note', 'hello']]) {
    assert.equal(derive(name, {...initial(request), [name]: value}), null, `${name}="${value}" changes nothing`);
  }
});

test('approve pop-up: the live summary follows the price and warns on a loss; no settings means a plain form', () => {
  const request = form();
  const loss = renderToStaticMarkup(<>{request.summary!({...initial(request), price: '3.79'})}</>);
  assert.match(loss, /This price loses money on every sale/);
  const fine = renderToStaticMarkup(<>{request.summary!({...initial(request), price: '9.99'})}</>);
  assert.match(fine, /£4\.11 \(41\.1%\)/);
  assert.match(renderToStaticMarkup(<>{request.summary!({...initial(request), price: ''})}</>), /Type a price/);

  const plain = form(false);
  assert.deepEqual(plain.fields.map((field) => field.name), ['price', 'competitor', 'note']);
  assert.equal(plain.derive, undefined);
  assert.equal(initial(plain).price, '3.79'); // old default: cost x 1.5
  assert.match(renderToStaticMarkup(<>{plain.summary!({})}</>), /Save Cost settings for this market/);
  assert.equal(initial(form(true, null)).price, '', 'no supplier cost, no guess');
  assert.equal(buildApproveForm({name: 'x', currency: 'GBP', unitCost: 1, settings, isPossibleDuplicate: true}).fields.find((field) => field.name === 'note')?.required, true);
});

test('approve pop-up is wired in from the page and the dialog supports live fields', () => {
  const page = read('app/admin/discovery/page.tsx');
  assert.match(page, /buildApproveForm\(/);
  assert.match(page, /\/approve/);
  const dialog = read('components/admin/useAdminDialog.tsx');
  assert.match(dialog, /request\.derive\?\.\(/);
  assert.match(dialog, /request\.summary \? request\.summary\(values\)/);
});

test('Product discovery has a search box that filters candidates by name, category or SKU', () => {
  const src = readFileSync(join(process.cwd(), 'app/admin/discovery/page.tsx'), 'utf8');
  assert.match(src, /type="search"/);
  assert.match(src, /words\.every\(\(word\) => text\.includes\(word\)\)/);
  assert.match(src, /shown\.map\(\(candidate\)/);
});

test('Product discovery can order candidates by cost or name; the ranking list has a search box', () => {
  const page = readFileSync(join(process.cwd(), 'app/admin/discovery/page.tsx'), 'utf8');
  assert.match(page, /Supplier cost, lowest first/);
  assert.match(page, /Name, A to Z/);
  const view = readFileSync(join(process.cwd(), 'components/admin/DiscoveryRankingView.tsx'), 'utf8');
  assert.match(view, /id="ranking-search"/);
});

const withVat = pricingInputsFor({...settings, vatPercent: 20}, 2.53, 'GBP');

test('VAT: when a rate is set the price includes VAT and it is taken off before profit', () => {
  const r = priceBreakdown(withVat, 11.99);
  assert.equal(r.vat, 2);
  assert.equal(r.paymentFee, 0.38);
  assert.equal(r.profit, 4.08);
  assert.equal(priceBreakdown(gbp, 11.99).vat, 0, 'no rate means no VAT line');
  assert.ok(priceBreakdown(withVat, 8).profit < priceBreakdown(gbp, 8).profit, 'VAT lowers what you keep');
});

test('VAT: price for a target profit or margin still meets it, and break-even does not lose money', () => {
  for (const target of [1, 3.5, 6]) {
    const price = priceForProfit(withVat, target) as number;
    assert.ok(priceBreakdown(withVat, price).profit >= target - 0.011, String(target));
    assert.ok(priceBreakdown(withVat, price - 0.05).profit < target + 0.001);
  }
  const byMargin = priceForMargin(withVat, 30) as number;
  assert.ok(priceBreakdown(withVat, byMargin).marginPercent >= 29.9);
  const be = priceBreakdown(withVat, 9).breakEven as number;
  assert.ok(priceBreakdown(withVat, be).profit >= -0.011);
  assert.ok(priceBreakdown(withVat, be - 0.05).profit < 0);
  assert.equal(priceForMargin(withVat, 95), null, 'unreachable margin');
});

test('VAT shows as its own line in the summary and the settings line names the rate', () => {
  const html = renderToStaticMarkup(<ProfitSummary breakdown={priceBreakdown(withVat, 11.99)} currency="GBP" settingsLine="x" />);
  assert.match(html, /VAT included in the price/);
  assert.match(html, /-£2\.00/);
  assert.ok(!/VAT is not included/.test(html));
  const request = buildApproveForm({name: 'x', currency: 'GBP', unitCost: 2.53, settings: {...settings, vatPercent: 20}, isPossibleDuplicate: false});
  assert.match(renderToStaticMarkup(<>{request.summary!({price: '11.99'})}</>), /VAT 20%/);
});

test('competitor price: shows how far above or below it you are and what matching it leaves', () => {
  const request = form();
  assert.ok(request.fields.some((f) => f.name === 'competitor'));
  const html = renderToStaticMarkup(<>{request.summary!({price: '12', competitor: '8'})}</>);
  assert.match(html, /50% higher than/);
  assert.match(html, /Matching it, you would keep £2\.15 per sale/);
  assert.match(renderToStaticMarkup(<>{request.summary!({price: '12', competitor: '4'})}</>), /Matching it would lose money/);
  assert.ok(!/competitor-line/.test(renderToStaticMarkup(<>{request.summary!({price: '12', competitor: ''})}</>)));
  const plain = renderToStaticMarkup(<>{form(false).summary!({price: '12', competitor: '10'})}</>);
  assert.match(plain, /20% higher than/);
});

import ProductProfitPanel from '../components/admin/ProductProfitPanel';

test('product edit panel: shows what you keep and the competitor comparison from the typed supplier cost; needs saved settings', () => {
  const html = renderToStaticMarkup(<ProductProfitPanel productId="p1" price="11.92" onPrice={() => {}} settings={settings} initialCost="2.53" initialCompetitor="9" />);
  assert.match(html, /What you keep per sale \(UK\)/);
  assert.match(html, /You keep per sale/);
  assert.match(html, /£6\.0\d \(50\.\d%\)/);
  assert.match(html, /32% higher than|33% higher than/);
  const noCost = renderToStaticMarkup(<ProductProfitPanel productId="p1" price="11.92" onPrice={() => {}} settings={settings} />);
  assert.match(noCost, /Enter what the supplier charges you/);
  assert.match(noCost, /disabled/);
  assert.match(renderToStaticMarkup(<ProductProfitPanel productId="p1" price="11.92" onPrice={() => {}} settings={undefined} />), /Save Cost settings for the UK/);
});

test('product edit form shows the £ sign on the price and the panel; the saved catalogue fields are unchanged', () => {
  const src = read('app/admin/products/page.tsx');
  assert.match(src, /Price \(GBP\)/);
  assert.match(src, />£<\/span>/);
  assert.match(src, /<ProductProfitPanel/);
  assert.match(src, /price: Number\(form\.price\)/);
  assert.ok(!/supplierCost|unitCost/.test(src.split('body: JSON.stringify')[1]?.split('}),')[0] ?? ''), 'the supplier cost is never sent to the catalogue API');
});

test('product edit: opening the form scrolls to it and closing returns to the product that was being edited', () => {
  const src = read('app/admin/products/page.tsx');
  assert.match(src, /formRef\.current\?\.scrollIntoView/);
  assert.match(src, /product-row-/);
  assert.match(src, /returnToId\.current = editing\.id/);
  assert.match(src, /prefers-reduced-motion/);
});

test('returns, platform fee and ad cost are taken off when set, and priceForMargin still reaches the margin', () => {
  const withExtras = pricingInputsFor({...settings, returnsPercent: 5, platformFeePercent: 10, adCostPerOrder: 1}, 2.53, 'GBP');
  const plain = priceBreakdown(gbp, 10);
  const extra = priceBreakdown(withExtras, 10);
  assert.equal(extra.otherCosts, 2.5);
  assert.equal(plain.otherCosts, 0);
  assert.equal(Number((plain.profit - extra.profit).toFixed(2)), 2.5);
  const price = priceForMargin(withExtras, 30) as number;
  assert.ok(priceBreakdown(withExtras, price).marginPercent >= 29.9);
});

test('the TikTok rule is posted x markup (not a currency conversion) and flags supplier cost not below the posted price', () => {
  assert.equal(tiktokRulePrice(20, 1.25, 2), 25);
  assert.equal(tiktokRulePrice(0, 1.25, 2), null);
  assert.equal(tiktokRulePrice(20, 0.9, 2), null);
  assert.equal(tiktokRuleProblems(20, 8).length, 0);
  assert.equal(tiktokRuleProblems(20, 20).length, 1);
});

test('the approve pop-up sets the price from a TikTok posted price', () => {
  const form = buildApproveForm({name: 'Hoodie', currency: 'GBP', unitCost: 8, settings, isPossibleDuplicate: false});
  const out = form.derive?.('tiktok', {price: '', profit: '', margin: '', tiktok: '20', competitor: '', note: ''});
  assert.equal(out?.price, '25');
});
