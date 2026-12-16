import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import CostProfitView, {EMPTY_PROFIT_INPUT, PRICE_NEEDED} from '../components/admin/CostProfitView';
import CostAndProfitPage from '../app/admin/insights/costs/page';
import {adminGroups} from '../components/admin/admin-navigation';

const ready = {...EMPTY_PROFIT_INPUT, sellingPrice: '20', supplierCost: '8', deliveryCost: '3', feePercent: '2.5', feeFixed: '0.2'};

test('empty state: one h1, how to read, assumption label, no invented numbers, VAT not included', () => {
  const html = renderToStaticMarkup(<CostAndProfitPage />);
  assert.equal((html.match(/<h1/g) ?? []).length, 1);
  assert.match(html, /<h1[^>]*>Cost and profit<\/h1>/);
  assert.match(html, /How to read this/);
  assert.match(html, /No result yet\. Still needed from you/);
  assert.match(html, /Assumption: payment fee rate/);
  assert.match(html, /confirmed with the\s+provider and an accountant|confirm real figures with the provider and an accountant/i);
  assert.match(html, /VAT is not included/);
  assert.match(html, /<label for="cost-market"/);
  assert.match(html, /<label for="cost-price"/);
  assert.doesNotMatch(html, /Profit per sale \(before VAT\)/);
});

test('running-cost template shows every unset price as price needed', () => {
  const html = renderToStaticMarkup(<CostProfitView />);
  assert.ok((html.match(new RegExp(PRICE_NEEDED.replace(/[()/]/g, '\\$&'), 'g')) ?? []).length >= 9);
  assert.match(html, /Website hosting/);
  assert.match(html, /Transactional email/);
  assert.doesNotMatch(html, /£\s?\d|GBP\s?\d/, 'no price appears on screen without the owner typing one');
});

test('real state: typed figures give fee, profit, margin and break-even in GBP', () => {
  const html = renderToStaticMarkup(<CostProfitView initial={ready} />);
  assert.match(html, /Payment fee per sale/);
  assert.match(html, /GBP\s?0\.70/);
  assert.match(html, /GBP\s?8\.30/);
  assert.match(html, /41\.5%/);
  assert.match(html, /GBP\s?11\.49/);
  assert.match(html, /Assumption typed by you on this screen\. It is not saved/);
  assert.doesNotMatch(html, /Profit is overstated/);
});

test('missing fee rate warns that profit is overstated; Nigeria uses NGN', () => {
  const html = renderToStaticMarkup(<CostProfitView initial={{...EMPTY_PROFIT_INPUT, market: 'NG', sellingPrice: '5000', supplierCost: '3000', deliveryCost: '0'}} />);
  assert.match(html, /Profit is overstated/);
  assert.match(html, /NGN\s?2,000\.00/);
});

test('error state: invalid entry shows an alert, no result', () => {
  const html = renderToStaticMarkup(<CostProfitView initial={{...ready, sellingPrice: '-4'}} />);
  assert.match(html, /role="alert"/);
  assert.match(html, /Selling price must be a number/);
  assert.doesNotMatch(html, /Payment fee per sale/);
});

test('read-only: no form submit or save controls; one nav entry after Discovery Ranking', () => {
  const html = renderToStaticMarkup(<CostProfitView initial={ready} />);
  assert.doesNotMatch(html, /<form|<button|type="submit"/);
  const items = adminGroups.find(g => g.label === 'Commerce intelligence')!.items;
  const index = items.findIndex(i => i.href === '/admin/discovery/ranking');
  assert.ok(items.findIndex(i => i.href === '/admin/insights/costs') > index);
  assert.equal(items.filter(i => i.href === '/admin/insights/costs').length, 1);
});
