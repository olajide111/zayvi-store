import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {NextRequest} from 'next/server';
import BillingPlansView from '../components/admin/BillingPlansView';
import {buildAdminBillingOverview} from '../lib/billing/admin-overview';
import {ADMIN_COOKIE, createAdminSession} from '../lib/admin-auth';
import {GET as plansRoute} from '../app/api/admin/billing/plans/route';

test('real state: plans, comparison table, mode and the not-connected panel', () => {
  const html = renderToStaticMarkup(<BillingPlansView data={buildAdminBillingOverview({mode: 'shadow'})} />);
  assert.equal((html.match(/<h1/g) ?? []).length, 1);
  assert.match(html, /<h1[^>]*>Plans and billing<\/h1>/);
  assert.match(html, /How to read this/);
  assert.match(html, /<th scope="col"[^>]*>Growth<\/th>/);
  assert.match(html, /Premium themes/);
  assert.match(html, /Current mode: <strong>shadow<\/strong>/);
  assert.match(html, /Shadow: plan checks run/);
  assert.match(html, /Price not set \(owner decision\)/);
  assert.match(html, /Assumption/);
  for (const text of ['No subscription store', 'No payment-provider webhook', 'No checks inside the AWS Lambdas', 'Plan prices not set']) {
    assert.ok(html.includes(text), text);
  }
  assert.doesNotMatch(html, /<button|<input|<form/, 'read-only: no controls');
  assert.doesNotMatch(html, /subscribers|revenue:/i);
});

test('empty state tells the owner what is missing', () => {
  const html = renderToStaticMarkup(<BillingPlansView data={null} />);
  assert.match(html, /No plan data was returned/);
  assert.match(html, /Team One must supply/);
});

test('loading and error states', () => {
  assert.match(renderToStaticMarkup(<BillingPlansView data={null} loading />), /Loading plans/);
  const html = renderToStaticMarkup(<BillingPlansView data={null} error="Unable to load plans and billing." />);
  assert.match(html, /role="alert"[^>]*>Unable to load plans and billing\./);
});

test('plans route is admin only', async () => {
  const url = 'https://zayvi.store/api/admin/billing/plans';
  assert.equal((await plansRoute(new NextRequest(url))).status, 401);
  const saved = {secret: process.env.ZAYVI_UPLOAD_SECRET, password: process.env.ZAYVI_ADMIN_PASSWORD};
  process.env.ZAYVI_UPLOAD_SECRET = 'test-only-secret';
  process.env.ZAYVI_ADMIN_PASSWORD = 'test-only-password';
  try {
    const session = createAdminSession();
    const ok = await plansRoute(new NextRequest(url, {headers: {cookie: `${ADMIN_COOKIE}=${session}`}}));
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).plans.length, 3);
  } finally {
    if (saved.secret === undefined) delete process.env.ZAYVI_UPLOAD_SECRET; else process.env.ZAYVI_UPLOAD_SECRET = saved.secret;
    if (saved.password === undefined) delete process.env.ZAYVI_ADMIN_PASSWORD; else process.env.ZAYVI_ADMIN_PASSWORD = saved.password;
  }
});
