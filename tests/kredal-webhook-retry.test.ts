import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { resolveKredalReturnRefund } from "../lib/kredal-test-refund";
import { kredalConnectStateHash, matchesKredalConnectState, newKredalConnectState } from "../lib/kredal-connect-state";
import { PGlite } from "@electric-sql/pglite";

test("Kredal retries one early Preview payment without replaying terminal events", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE commerce_orders (
        id text PRIMARY KEY, tenant_id text, order_number text, order_status text,
        payment_status text, total numeric, store_id text, updated_at timestamptz,
        source text, market_code text, currency_code text
      );
      CREATE TABLE commerce_payment_attempts (
        id text PRIMARY KEY DEFAULT gen_random_uuid()::text, tenant_id text, order_id text, provider text,
        status text, amount numeric, currency_code text, created_at timestamptz DEFAULT now(),
        updated_at timestamptz, provider_reference text, provider_payload jsonb, idempotency_key text,
        UNIQUE (tenant_id, provider, idempotency_key)
      );
      CREATE TABLE stores (id text, tenant_id text, slug text, status text);
      INSERT INTO stores VALUES ('store', 'tenant', 'main', 'active');
      CREATE TABLE commerce_payment_connections (
        id text PRIMARY KEY DEFAULT gen_random_uuid()::text, tenant_id text, store_id text, platform text,
        external_connection_id text, status text CHECK (status IN ('pending','active','revoked')),
        approved_at timestamptz, revoked_at timestamptz, updated_at timestamptz, metadata jsonb DEFAULT '{}',
        created_at timestamptz DEFAULT now(), UNIQUE(tenant_id, store_id, platform)
      );
      CREATE TABLE commerce_payment_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id text, platform text,
        external_event_id text, event_type text, provider_sequence integer, schema_version text,
        livemode boolean, business_id text, provider_object_id text, provider_reference text,
        provider_connection_id text, payload jsonb, processing_status text, processing_note text,
        received_at timestamptz DEFAULT now(), processed_at timestamptz, payment_attempt_id text,
        connection_id text, UNIQUE(tenant_id, platform, external_event_id)
      );
      INSERT INTO commerce_orders VALUES
        ('9c576c83-9202-4e51-96d6-9c04378d4aa8', 'tenant', 'ZV-TEST', 'draft', 'unpaid', 325, 'store', now(), 'preview', 'NG', 'NGN');
      INSERT INTO commerce_payment_connections (id, tenant_id, store_id, platform, external_connection_id, status) VALUES ('connection', 'tenant', 'store', 'kredal', 'kc_preview', 'active');
      INSERT INTO commerce_payment_events (tenant_id, platform, external_event_id, provider_sequence,
        provider_reference, provider_connection_id, processing_status)
        VALUES ('tenant', 'kredal', 'evt_other_order', 100, 'ZV-OTHER', 'kc_preview', 'applied'),
          ('tenant', 'kredal', 'evt_other_connection', 200, 'ZV-OTHER', 'kc_other', 'applied');
    `);

    await db.exec(readFileSync("database/migrations/0033_kredal_connection_outcomes.sql", "utf8"));
    const source = readFileSync("infra/lambda/index.js", "utf8");
    const functionCode = source.slice(source.indexOf("async function saveKredalConnection("), source.indexOf("async function listKredalEvents("));
    const { mapKredalPaymentState, isKredalRefundRegression } = require(process.cwd() + "/infra/lambda/kredal-payment-state.js");
    const { store, cursor, create, currentAttempt, saveConnection } = runInNewContext(functionCode + "\n({ store: storeKredalEvent, cursor: getKredalConnectionCursor, create: createKredalPaymentAttempt, currentAttempt: getKredalPaymentAttempt, saveConnection: saveKredalConnection })", {
      mapKredalPaymentState,
      isKredalRefundRegression,
      getPool: () => ({ connect: async () => ({ release() {} }) }),
      withTenant: async (_client: unknown, work: (tx: unknown, tenantId: string) => Promise<unknown>) =>
        db.transaction(tx => work({
          async query(sql: string, values: unknown[]) {
            const result = await tx.query(sql, values);
            return { rows: result.rows, rowCount: result.rows.length };
          },
        }, "tenant")),
    });

    const hash = "1".repeat(64);
    await db.query("UPDATE commerce_payment_connections SET metadata = jsonb_build_object('connectStateHash', $1::text) WHERE id = 'connection'",[hash]);
    const confirmation = { externalConnectionId: "kc_preview", status: "active", metadata: { businessName: "Seller" },
      expected: { id: "kc_preview", status: "active", connectStateHash: hash, lastKredalSequence: null } };
    assert.equal((await saveConnection(confirmation)).connection.metadata.businessName, "Seller");
    await assert.rejects(saveConnection(confirmation), /connection changed/);
    assert.equal(await cursor("kc_preview"), 100);
    assert.equal(await cursor("kc_other"), 200);
    await db.exec("INSERT INTO commerce_payment_connections (id, tenant_id, store_id, platform, external_connection_id, status) VALUES ('declined', 'tenant', 'store2', 'kredal', 'kc_declined', 'pending')");
    const declined = { id: "evt_declined", type: "connection.declined", livemode: false, sequence: 1, data: { id: "kc_declined" } };
    assert.equal((await store({ payload: declined })).applied, true);
    assert.equal((await store({ payload: declined })).duplicate, true);
    assert.deepEqual((await db.query("SELECT status FROM commerce_payment_connections WHERE id = 'declined'")).rows, [{ status: "declined" }]);

    const event = {
      id: "evt_early", livemode: false, type: "payment.paid", sequence: 12,
      data: {
        reference: "ZV-TEST", id: "rq_preview", connection_id: "kc_preview",
        payment_state: "succeeded", amount_minor: 32500, currency: "NGN",
      },
    };
    const first = await store({ payload: event });
    assert.equal(first.retryable, true);
    assert.equal(first.applied, false);
    const earlyRetry = await store({ payload: event });
    assert.equal(earlyRetry.retryable, true);

    const unknown = await store({ payload: {
      ...event, id: "evt_unknown", data: { ...event.data, reference: "ZV-UNKNOWN" },
    } });
    assert.equal(unknown.retryable, false);

    await db.exec(`
      INSERT INTO commerce_payment_attempts (id, tenant_id, order_id, provider, status, amount, currency_code)
        VALUES ('attempt', 'tenant', '9c576c83-9202-4e51-96d6-9c04378d4aa8', 'kredal', 'pending', 325, 'NGN');
    `);

    const changedPayload = await store({ payload: { ...event, data: { ...event.data, amount_minor: 1 } } });
    assert.equal(changedPayload.duplicate, true);
    const retry = await store({ payload: event });
    assert.equal(retry.applied, true);
    assert.equal(retry.storedAt?.getTime(), first.storedAt?.getTime());
    assert.equal((await store({ payload: event })).duplicate, true);

    const ledger = await db.query("SELECT processing_status FROM commerce_payment_events WHERE external_event_id = 'evt_early'");
    assert.deepEqual(ledger.rows, [{ processing_status: "applied" }]);
    const payment = await db.query("SELECT payment_status FROM commerce_orders WHERE id = '9c576c83-9202-4e51-96d6-9c04378d4aa8'");
    assert.deepEqual(payment.rows, [{ payment_status: "paid" }]);

    const mismatchedId = await store({ payload: {
      ...event, id: "evt_wrong_attempt", sequence: 13,
      data: { ...event.data, id: "rq_other" },
    } });
    assert.equal(mismatchedId.applied, false);
    assert.equal(mismatchedId.reason, "payment_attempt_not_found");

    await db.exec(`
      UPDATE commerce_orders SET payment_status = 'pending', order_status = 'pending_payment' WHERE id = '9c576c83-9202-4e51-96d6-9c04378d4aa8';
      UPDATE commerce_payment_attempts SET status = 'pending' WHERE id = 'attempt';
    `);
    const expired = await store({ payload: {
      ...event, id: "evt_expired", type: "payment.expired", sequence: 14,
      data: { ...event.data, payment_state: "expired" },
    } });
    assert.equal(expired.applied, true);
    const expiredOrder = await db.query("SELECT payment_status, order_status FROM commerce_orders WHERE id = '9c576c83-9202-4e51-96d6-9c04378d4aa8'");
    assert.deepEqual(expiredOrder.rows, [{ payment_status: "failed", order_status: "pending_payment" }]);

    const orderId = "9c576c83-9202-4e51-96d6-9c04378d4aa8";
    const nextAttempt = {
      orderId, previousAttemptId: "attempt", providerReference: "rq_attempt_two",
      idempotencyKey: "kredal-test-attempt-two", providerPayload: { previous_attempt_id: "rq_preview" },
    };
    await assert.rejects(create({ ...nextAttempt, previousAttemptId: "not-latest" }), { statusCode: 409 });
    const created = await create(nextAttempt);
    assert.equal((await create(nextAttempt)).id, created.id);
    assert.equal((await currentAttempt(orderId)).attemptCount, 2);
    const late = await store({ payload: {
      ...event, id: "evt_late_expiry", type: "payment.expired", sequence: 15,
      data: { ...event.data, payment_state: "expired" },
    } });
    assert.equal(late.reason, "earlier_attempt");
    const latePaid = await store({ payload: { ...event, id: "evt_late_paid", sequence: 16 } });
    assert.equal(latePaid.applied, false);
    assert.equal(latePaid.ignored, false);
    const errors = await db.query("SELECT processing_status FROM commerce_payment_events WHERE external_event_id = 'evt_late_paid'");
    assert.deepEqual(errors.rows, [{ processing_status: "failed" }]);
    assert.equal((await currentAttempt(orderId)).orderPaymentStatus, "pending");
    const nextPaid = await store({ payload: {
      ...event, id: "evt_second_paid", sequence: 17, data: { ...event.data, id: "rq_attempt_two" },
    } });
    assert.equal(nextPaid.applied, true);
    assert.equal((await currentAttempt(orderId)).orderPaymentStatus, "paid");

  } finally {
    await db.close();
  }
});


test("Kredal refund retries reuse one return ID and separate equal-value refunds", () => {
  const orderId = "f3d9f5b3-3940-4357-a0cb-098e53780e8d";
  const first = "f19cdeff-5e83-4558-8e8f-c18a0fcbd71b";
  const second = "ab95b7be-67d9-4a81-98f2-07ac694c4152";
  const record = {
    orderId, orderSource: "preview", marketCode: "NG", currency: "NGN", status: "received",
    orderPaymentStatus: "paid", refundStatus: "pending_provider", requestedRefundAmount: 13.45,
  };
  const original = resolveKredalReturnRefund({ ...record, id: first }, first, orderId);
  assert.deepEqual(original, { amountMinor: 1345, idempotencyKey: "kredal-refund-" + first });
  assert.deepEqual(resolveKredalReturnRefund({ ...record, id: first, orderPaymentStatus: "refunded" }, first, orderId), original);
  assert.deepEqual(resolveKredalReturnRefund({ ...record, id: second }, second, orderId),
    { amountMinor: 1345, idempotencyKey: "kredal-refund-" + second });
  assert.equal(resolveKredalReturnRefund({ ...record, id: second }, first, orderId), null);
  assert.equal(resolveKredalReturnRefund({ ...record, id: first, orderId: second }, first, orderId), null);
  assert.equal(resolveKredalReturnRefund({ ...record, id: first, orderSource: "storefront" }, first, orderId), null);
  assert.equal(resolveKredalReturnRefund({ ...record, id: first, refundStatus: "refunded" }, first, orderId), null);
  assert.equal(resolveKredalReturnRefund({ ...record, id: first, requestedRefundAmount: 13.451 }, first, orderId), null);
});


test("Kredal connect state is bound to the initiating admin session, store and connection", () => {
  const state = newKredalConnectState();
  assert.match(state, /^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(state, newKredalConnectState());
  const expected = kredalConnectStateHash(state, "admin-session", "store", "kc_connection");
  assert.equal(matchesKredalConnectState(expected, expected), true);
  assert.equal(matchesKredalConnectState(expected, kredalConnectStateHash(state, "other-session", "store", "kc_connection")), false);
  assert.equal(matchesKredalConnectState(expected, kredalConnectStateHash(state, "admin-session", "other-store", "kc_connection")), false);
  assert.equal(matchesKredalConnectState(expected, kredalConnectStateHash(state, "admin-session", "store", "kc_other")), false);
  assert.equal(matchesKredalConnectState(expected, kredalConnectStateHash("bad state", "admin-session", "store", "kc_connection")), false);
});
