import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {buildCjOrder, type CjOrderInput} from '../lib/discovery/cj-order';

const base: CjOrderInput = {
  orderNumber: 'ZV-1001', customerName: 'Ada Obi', email: 'ada@example.com', paymentStatus: 'paid', marketCode: 'GB',
  address: {line1: '1 High St', line2: 'Flat 2', city: 'London', region: 'Greater London', postcode: 'N1 1AA', countryCode: 'GB'},
  lines: [{productName: 'Glass Bottle', supplierSku: 'CJ-123', quantity: 2}], logisticName: 'CJPacket', sandbox: true,
};

test('a paid, complete order builds a create-only CJ body', () => {
  const prep = buildCjOrder(base);
  assert.ok(prep.ok);
  const p = prep.payload as Record<string, unknown>;
  assert.equal(p.payType, 3, 'never pays');
  assert.equal(p.isSandbox, 1);
  assert.equal(p.shippingCountryCode, 'GB');
  assert.equal(p.shippingCountry, 'United Kingdom');
  assert.equal(p.shippingAddress, '1 High St, Flat 2');
  assert.deepEqual(p.products, [{sku: 'CJ-123', quantity: 2}]);
  assert.equal(buildCjOrder({...base, sandbox: false}).payload?.isSandbox, 0);
});

test('unpaid, missing address, missing SKU or shipping method are named, with no body', () => {
  assert.match(buildCjOrder({...base, paymentStatus: 'pending'}).problems.join(' '), /not paid/);
  assert.match(buildCjOrder({...base, address: null}).problems.join(' '), /No delivery address/);
  assert.match(buildCjOrder({...base, lines: [{productName: 'X', supplierSku: '', quantity: 1}]}).problems.join(' '), /no supplier SKU/);
  assert.match(buildCjOrder({...base, logisticName: ' '}).problems.join(' '), /shipping method/);
  assert.match(buildCjOrder({...base, address: {...base.address, region: ''}}).problems.join(' '), /province/);
  assert.equal(buildCjOrder({...base, paymentStatus: 'failed'}).payload, null);
});

test('the preparation code never reads the key, never talks to CJ directly and never pays', () => {
  for (const file of ['lib/discovery/cj-order.ts', 'components/admin/CjOrderPanel.tsx']) {
    const code = readFileSync(join(process.cwd(), file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(code, /process\.env|CJ-Access-Token|payType:\s*[12]\b|cjdropshipping|payBalance/i);
    // The only network call allowed is to Zayvi's own create-order route (unpaid orders only).
    for (const call of code.match(/fetch\([^)]*/g) ?? []) {
      assert.match(call, /\/api\/admin\/discovery\/connectors\/cj\/create-order/);
    }
  }
});
