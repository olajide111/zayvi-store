import { createHmac } from "node:crypto";
import { squareSandboxWebhookUrl, validSquareWebhookSignature } from "../lib/square-webhook-signature";
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { recordSquareSandboxPayment, registerSquareSandboxCheckout, reconcileSquareSandboxPayment } from '../infra/lambda/square-sandbox-ledger';

test('Square sandbox ledger records one payment and rejects mismatched orders', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE commerce_orders (
        id text PRIMARY KEY, tenant_id text, order_number text, order_status text,
        payment_status text, total numeric(20,4), source text, market_code text,
        currency_code text, updated_at timestamptz
      );
      CREATE TABLE commerce_payment_attempts (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id text, order_id text,
        provider text, idempotency_key text, provider_reference text, status text,
        amount numeric(20,4), currency_code text, provider_payload jsonb,
        created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(),
        UNIQUE (tenant_id, provider, idempotency_key),
        UNIQUE (tenant_id, provider, provider_reference)
      );
      INSERT INTO commerce_orders VALUES
        ('a', 'zayvi', 'GB-ORDER-1', 'draft', 'unpaid', 61.95, 'preview', 'GB', 'GBP'),
        ('b', 'zayvi', 'GB-ORDER-2', 'draft', 'unpaid', 61.95, 'preview', 'GB', 'GBP'),
        ('c', 'zayvi', 'LIVE-ORDER', 'draft', 'unpaid', 61.95, 'storefront', 'GB', 'GBP'),
        ('d', 'other', 'OTHER-ORDER', 'draft', 'unpaid', 61.95, 'preview', 'GB', 'GBP');
    `);
    const input = { orderNumber: 'GB-ORDER-1', squareOrderId: 'square-order', paymentId: 'square-pay', amountMinor: 6195 };
    const record = (changes: Partial<typeof input>) => db.transaction(tx => recordSquareSandboxPayment(tx, 'zayvi', { ...input, ...changes }));
    await assert.rejects(record({ amountMinor: 6194 }), { statusCode: 409 });
    await assert.rejects(record({ orderNumber: 'LIVE-ORDER' }), { statusCode: 409 });
    await assert.rejects(record({ orderNumber: 'OTHER-ORDER' }), { statusCode: 409 });
    const register = (changes: Partial<typeof input> = {}) =>
      db.transaction(tx => registerSquareSandboxCheckout(tx, 'zayvi', { ...input, ...changes }));
    assert.deepEqual(await register(), { registered: true });
    assert.deepEqual(await register(), { registered: true });
    await assert.rejects(register({ squareOrderId: 'another-square-order' }), { statusCode: 409 });
    await assert.rejects(record({ squareOrderId: 'another-square-order' }), { statusCode: 409 });
    const reconcile = (changes: Partial<typeof input> = {}) =>
      db.transaction(tx => reconcileSquareSandboxPayment(tx, 'zayvi', { ...input, ...changes }));
    assert.deepEqual(await reconcile({ squareOrderId: 'unrelated-square-order' }), { recorded: false });
    assert.deepEqual(await reconcile(), { recorded: true });
    assert.deepEqual(await reconcile(), { recorded: true });
    assert.deepEqual(await record({}), { recorded: true });
    assert.deepEqual(await record({}), { recorded: true });
    await assert.rejects(record({ orderNumber: 'GB-ORDER-2' }), { statusCode: 409 });
    await assert.rejects(record({ paymentId: 'different-payment' }), { statusCode: 409 });
    const attempts = await db.query("SELECT order_id, provider_reference, status, amount::text FROM commerce_payment_attempts");
    assert.deepEqual(attempts.rows, [{ order_id: 'a', provider_reference: 'square-pay', status: 'captured', amount: '61.9500' }]);
    const orders = await db.query<{ order_status: string; payment_status: string }>("SELECT id, order_status, payment_status FROM commerce_orders ORDER BY id");
    assert.deepEqual(orders.rows.map(row => [row.order_status, row.payment_status]), [
      ['confirmed', 'paid'], ['draft', 'unpaid'], ['draft', 'unpaid'], ['draft', 'unpaid'],
    ]);
  } finally {
    await db.close();
  }
});

test("Square webhook signatures bind the exact URL and raw request body", () => {
  const key = "sandbox-subscription-test-key";
  const body = Buffer.from('{ "type": "payment.updated" }');
  const signature = createHmac("sha256", key).update(squareSandboxWebhookUrl + body.toString()).digest("base64");
  assert.equal(validSquareWebhookSignature(body, signature, key), true);
  assert.equal(validSquareWebhookSignature(Buffer.from('{"type":"payment.updated"}'), signature, key), false);
  assert.equal(validSquareWebhookSignature(body, signature, "different-key"), false);
  assert.equal(validSquareWebhookSignature(body, signature.slice(1), key), false);
  const other = createHmac("sha256", key).update(squareSandboxWebhookUrl + "/" + body.toString()).digest("base64");
  assert.equal(validSquareWebhookSignature(body, other, key), false);
});
