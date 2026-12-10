import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
import {NextRequest} from 'next/server';
import SourceConnectionsPage from '../app/admin/discovery/connections/page';
import {CHANNEL_CARDS, SOURCE_CARDS} from '../components/admin/SourceConnectionsView';
import {ADMIN_COOKIE, createAdminSession} from '../lib/admin-auth';
import {GET as cjGet, POST as cjPost} from '../app/api/admin/discovery/connectors/cj/route';
import {POST as warehouseCheckPost} from '../app/api/admin/discovery/connectors/cj/warehouse-check/route';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

test('page renders headings, labelled fields and the review-first message', () => {
  const html = renderToStaticMarkup(<SourceConnectionsPage />);
  assert.match(html, /<h1[^>]*>Source connections<\/h1>/);
  assert.match(html, /Nothing here publishes a product/);
  for (const id of ['cj-market', 'cj-supplier', 'cj-keyword', 'cj-rate']) {
    assert.match(html, new RegExp(`<label for="${id}"`), `${id} has a label`);
  }
  assert.match(html, /Send selected products to review/);
  assert.match(html, /Where products come from/);
  assert.match(html, /Where products could be sold later/);
});

test('channel facts say what the official sites said and claim nothing more', () => {
  const tiktok = CHANNEL_CARDS.find((card) => card.name === 'TikTok Shop');
  assert.match(tiktok?.note ?? '', /UK is on TikTok/);
  assert.match(tiktok?.note ?? '', /Nigeria is not on that list/);
  assert.ok(CHANNEL_CARDS.some((card) => /selected Pro sellers/.test(card.note)));
  assert.ok(SOURCE_CARDS.every((card) => card.status.length > 0));
  assert.ok(CHANNEL_CARDS.concat(SOURCE_CARDS).every((card) => !/will sell|guarantee/i.test(card.note)));
});

test('route is admin-only, says when CJ is not connected, and never exports a publish path', async () => {
  const anon = await cjGet(new NextRequest('http://localhost/api/admin/discovery/connectors/cj'));
  assert.equal(anon.status, 401);
  const anonPost = await cjPost(new NextRequest('http://localhost/api/admin/discovery/connectors/cj', {method: 'POST', body: '{}'}));
  assert.equal(anonPost.status, 401);

  const saved = {secret: process.env.ZAYVI_UPLOAD_SECRET, pass: process.env.ZAYVI_ADMIN_PASSWORD, key: process.env.ZAYVI_CJ_API_KEY};
  process.env.ZAYVI_UPLOAD_SECRET = process.env.ZAYVI_UPLOAD_SECRET || 'localsecret';
  process.env.ZAYVI_ADMIN_PASSWORD = process.env.ZAYVI_ADMIN_PASSWORD || 'localpass';
  delete process.env.ZAYVI_CJ_API_KEY;
  try {
    const cookie = `${ADMIN_COOKIE}=${createAdminSession()}`;
    const make = (method: string, body?: unknown) => new NextRequest('http://localhost/api/admin/discovery/connectors/cj', {method, headers: {cookie, 'content-type': 'application/json'}, body: body === undefined ? undefined : JSON.stringify(body)});
    const status = await cjGet(make('GET'));
    assert.equal(status.status, 200);
    assert.deepEqual(await status.json(), {configured: false, publishes: false});
    const post = await cjPost(make('POST', {mode: 'preview', market: 'GB', usdRate: 0.8}));
    assert.equal(post.status, 503);
    assert.match(String((await post.json()).error), /not connected yet/);
  } finally {
    for (const [name, value] of [['ZAYVI_UPLOAD_SECRET', saved.secret], ['ZAYVI_ADMIN_PASSWORD', saved.pass], ['ZAYVI_CJ_API_KEY', saved.key]] as const) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
});

test('the connector sources contain no publish, approve or product-write calls', () => {
  for (const path of ['lib/discovery/live/cj.ts', 'lib/discovery/live/cj-request.ts', 'app/api/admin/discovery/connectors/cj/route.ts']) {
    const source = read(path);
    assert.doesNotMatch(source, /\/approve|\/reject|publish\s*\(|catalogue-products|\/products['"`]/i, path);
  }
  const route = read('app/api/admin/discovery/connectors/cj/route.ts');
  assert.match(route, /\/supplier-feed\/ingest/);
  assert.match(route, /sourceType: "connector"/);
  assert.ok(route.indexOf('hasAdminSession') < route.indexOf('process.env.ZAYVI_CJ_API_KEY'), 'the login check comes before the key is read');
});

test('the warehouse check route needs an admin login and a key, and reads only', async () => {
  const url = 'http://localhost/api/admin/discovery/connectors/cj/warehouse-check';
  assert.equal((await warehouseCheckPost(new NextRequest(url, {method: 'POST', body: '{}'}))).status, 401);
  const saved = {secret: process.env.ZAYVI_UPLOAD_SECRET, pass: process.env.ZAYVI_ADMIN_PASSWORD, key: process.env.ZAYVI_CJ_API_KEY};
  process.env.ZAYVI_UPLOAD_SECRET = process.env.ZAYVI_UPLOAD_SECRET || 'localsecret';
  process.env.ZAYVI_ADMIN_PASSWORD = process.env.ZAYVI_ADMIN_PASSWORD || 'localpass';
  delete process.env.ZAYVI_CJ_API_KEY;
  try {
    const cookie = `${ADMIN_COOKIE}=${createAdminSession()}`;
    const response = await warehouseCheckPost(new NextRequest(url, {method: 'POST', headers: {cookie, 'content-type': 'application/json'}, body: JSON.stringify({keyword: 'bottle', market: 'GB'})}));
    assert.equal(response.status, 503);
  } finally {
    for (const [name, value] of [['ZAYVI_UPLOAD_SECRET', saved.secret], ['ZAYVI_ADMIN_PASSWORD', saved.pass], ['ZAYVI_CJ_API_KEY', saved.key]] as const) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
  const source = read('app/api/admin/discovery/connectors/cj/warehouse-check/route.ts');
  assert.ok(source.indexOf('hasAdminSession') < source.indexOf('process.env.ZAYVI_CJ_API_KEY'));
  assert.doesNotMatch(source, /supplier-feed|callZayviAwsApi|approve|publish/i);
  assert.match(renderToStaticMarkup(<SourceConnectionsPage />), /Check the in-stock filter/);
  assert.match(renderToStaticMarkup(<SourceConnectionsPage />), /Show the products other sellers list most first/);
});
