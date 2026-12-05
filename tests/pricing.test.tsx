import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
import {priceBreakdown, priceForMargin, priceForProfit, pricingInputsFor} from '../lib/discovery/pricing';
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
  for (const text of ['You charge the customer', '£7.99', 'Supplier cost', '-£2.53', 'Shipping you pay', '-£3.00', 'Payment fee', '-£0.32', 'You keep per sale', '£2.14 (26.8%)', 'Lowest price that does not lose money: £5.82', 'VAT, customs duty, marketing and returns are not included']) assert.ok(good.includes(text), text);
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
  assert.deepEqual(request.fields.map((field) => field.name), ['price', 'profit', 'margin', 'note']);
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
  assert.deepEqual(plain.fields.map((field) => field.name), ['price', 'note']);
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
