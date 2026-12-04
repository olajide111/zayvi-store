import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import StorefrontInterestView from '../components/admin/StorefrontInterestView';
import {interestToCsv, parseInterestOverview} from '../lib/storefront-interest-admin';
import {adminGroups} from '../components/admin/admin-navigation';

const data = {
  totals: [{market: 'GB', total: 2}, {market: 'NG', total: 1}],
  latest: [
    {market: 'GB', email: 'a@example.com', createdAt: '2026-12-04T10:30:00.000Z'},
    {market: 'NG', email: '=cmd@example.com', createdAt: '2026-12-03T09:00:00.000Z'},
  ],
};

test('shows totals, a phone-friendly list, a privacy note and a CSV link', () => {
  const html = renderToStaticMarkup(<StorefrontInterestView data={data} />);
  assert.equal((html.match(/<h1/g) ?? []).length, 1);
  assert.match(html, /Opening-day sign-ups/);
  assert.match(html, /United Kingdom/);
  assert.match(html, /a@example\.com/);
  assert.match(html, /2026-12-04 10:30 UTC/);
  assert.match(html, /href="\/api\/admin\/storefront-interest\?format=csv"/);
  assert.match(html, /personal email/);
  assert.match(html, /block w-full text-left text-sm sm:table/);
  assert.doesNotMatch(html, /<form|<input/, 'read-only');
});

test('empty and error states say what to do', () => {
  assert.match(renderToStaticMarkup(<StorefrontInterestView data={{totals: [], latest: []}} />), /No one has signed up yet/);
  assert.match(renderToStaticMarkup(<StorefrontInterestView data={null} />), /migration 0034/);
  assert.match(renderToStaticMarkup(<StorefrontInterestView data={null} error="Sign-ups could not be loaded." />), /role="alert"/);
});

test('CSV neutralises spreadsheet formulas and quotes awkward cells', () => {
  const csv = interestToCsv(data.latest);
  assert.match(csv, /^market,email,signed_up_at\r\n/);
  assert.match(csv, /NG,'=cmd@example\.com,/);
  assert.equal(interestToCsv([{market: 'GB', email: 'a,b@example.com', createdAt: 'x'}]).split('\r\n')[1], 'GB,"a,b@example.com",x');
});

test('only the shape the Lambda returns is accepted', () => {
  assert.deepEqual(parseInterestOverview(data), data);
  assert.equal(parseInterestOverview(null), null);
  assert.equal(parseInterestOverview({totals: 1, latest: []}), null);
  assert.deepEqual(parseInterestOverview({totals: [{market: 'GB', total: 'x'}], latest: [{market: 1}]}), {totals: [], latest: []});
});

test('the page is in the Insights menu', () => {
  const insights = adminGroups.find((group) => group.label === 'Insights')!;
  assert.ok(insights.items.some((item) => item.href === '/admin/storefront-interest'));
});
