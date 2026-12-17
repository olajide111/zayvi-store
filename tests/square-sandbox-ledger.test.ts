import { createHmac } from "node:crypto";
import { isSquareSandboxPaymentCandidate, squareSandboxWebhookUrl, validSquareWebhookSignature } from "../lib/square-webhook-signature";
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
    const reconcile = (changes: Partial<typeof input & { refundedMinor: number }> = {}) =>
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

    await assert.rejects(reconcile({ refundedMinor: 6196 }), { statusCode: 400 });
    await assert.rejects(reconcile({ refundedMinor: 6195, paymentId: 'wrong-payment' }), { statusCode: 409 });
    assert.deepEqual(await reconcile({ refundedMinor: 6195, orderNumber: 'GB-ORDER-2' }), { recorded: false });
    assert.deepEqual(await reconcile({ refundedMinor: 950 }), { recorded: true });
    assert.equal((await db.query<{payment_status:string}>("SELECT payment_status FROM commerce_orders WHERE id='a'")).rows[0].payment_status, 'partially_refunded');
    assert.deepEqual(await reconcile({ refundedMinor: 6195 }), { recorded: true });
    assert.deepEqual(await reconcile({ refundedMinor: 6195 }), { recorded: true });
    assert.deepEqual(await reconcile({ refundedMinor: 950 }), { recorded: true });
    assert.deepEqual(await reconcile(), { recorded: true });
    const refunded = await db.query<{payment_status:string;status:string;refunded_minor:string}>(
      "SELECT o.payment_status, a.status, a.provider_payload->>'refundedMinor' AS refunded_minor FROM commerce_orders o JOIN commerce_payment_attempts a ON a.order_id=o.id WHERE o.id='a'",
    );
    assert.deepEqual(refunded.rows, [{ payment_status: 'refunded', status: 'refunded', refunded_minor: '6195' }]);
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

test("Square relay forwards the original signed bytes and retries failed acknowledgement", async () => {
  const { readFileSync } = await import("node:fs");
  const { runInNewContext } = await import("node:vm");
  const source = readFileSync("infra/kredal-webhook/index.js", "utf8");
  const signature = Buffer.alloc(32, 1).toString("base64");
  const body = Buffer.from('{ "name": "caf\u00e9" }');
  let upstreamStatus = 200;
  let calls = 0;
  const exports: { handler?: (request: object) => Promise<{ statusCode: number }> } = {};
  runInNewContext(source, {
    exports, Buffer, AbortSignal, console: { error() {} },
    process: { env: { ZAYVI_PREVIEW_RELAY_SECRET_ARN: "test" } },
    require: (name: string) => ({
      "@aws-sdk/client-secrets-manager": {
        SecretsManagerClient: class { async send() { return { SecretString: "test-relay-token-1234" }; } },
        GetSecretValueCommand: class {},
      },
      "@aws-sdk/client-lambda": { LambdaClient: class {} },
      "./kredal-signature.cjs": { parseKredalSignatureHeader: () => null },
    })[name],
    fetch: async (url: string, options: RequestInit) => {
      calls++;
      assert.equal(url, squareSandboxWebhookUrl);
      assert.deepEqual(options.body, body);
      assert.equal(options.method, "POST");
      assert.equal(options.redirect, "error");
      assert.equal(new Headers(options.headers).get("x-square-hmacsha256-signature"), signature);
      assert.equal(new Headers(options.headers).get("x-vercel-protection-bypass"), "test-relay-token-1234");
      return Response.json({ received: true }, { status: upstreamStatus });
    },
  });
  const handler = exports.handler!;
  const request = {
    requestContext: { http: { method: "POST" } },
    routeKey: "POST /api/payments/kredal/webhook",
    rawPath: "/api/payments/kredal/webhook",
    headers: { "x-square-hmacsha256-signature": signature },
    body: body.toString("base64"),
    isBase64Encoded: true,
  };
  assert.equal((await handler({ ...request, headers: {} })).statusCode, 401);
  assert.equal((await handler({ ...request, headers: { ...request.headers, "x-kredal-signature": "conflict" } })).statusCode, 400);
  assert.equal((await handler({ ...request, routeKey: "POST /api/payments/square/webhook" })).statusCode, 404);
  assert.equal(calls, 0);
  assert.equal((await handler(request)).statusCode, 200);
  upstreamStatus = 503;
  assert.equal((await handler(request)).statusCode, 503);
  assert.equal(calls, 2);

  const notificationUrl = "https://example.execute-api.eu-west-2.amazonaws.com/api/payments/kredal/webhook";
  const externalSignature = createHmac("sha256", "key").update(notificationUrl).update(body).digest("base64");
  assert.equal(validSquareWebhookSignature(body, externalSignature, "key", notificationUrl), true);
  assert.equal(validSquareWebhookSignature(body, externalSignature, "key"), false);
});

test("Square's signed USD example cannot enter the UK payment lookup", () => {
  const locationId = "UK-SANDBOX";
  const envelope = (currency: string, location: string, status: string) => ({
    type: "payment.updated",
    data: { object: { payment: { status, location_id: location, amount_money: { currency } } } },
  });
  assert.equal(isSquareSandboxPaymentCandidate(envelope("USD", "EXAMPLE", "COMPLETED"), locationId), false);
  assert.equal(isSquareSandboxPaymentCandidate(envelope("GBP", "OTHER", "COMPLETED"), locationId), false);
  assert.equal(isSquareSandboxPaymentCandidate(envelope("GBP", locationId, "APPROVED"), locationId), false);
  assert.equal(isSquareSandboxPaymentCandidate(envelope("GBP", locationId, "COMPLETED"), locationId), true);
});
