import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { reserveOrVerifyKredalRefund } from "../infra/lambda/kredal-refund-cap";

const orderId = "9fe0bb40-c47b-4e08-a655-9f3338187a72";
const attemptId = "652e675a-bdaf-4db2-8c72-6d99bbd9aa4b";
const first = "e27cbf9f-c4cd-48ea-86a6-1babe4b65a83";
const second = "60e21364-472c-4a3a-a505-d3533b51cb15";
const tenant = "test-zayvi";
const captured = { id: "pay_refund_test", currency: "NGN", amount_minor: 10000, payment_state: "succeeded" };
const succeeded = (id: string, amount_minor: number) => ({ id, amount_minor, status: "succeeded" });
const partial = {
  ...captured, payment_state: "partially_refunded", refunded_minor: 6000, refunds: [succeeded("rf_1", 6000)],
};

test("caps confirmed and outstanding refunds against the captured payment balance", async context => {
  const db = new PGlite();
  context.after(() => db.close());
  await db.exec(`
    CREATE TABLE commerce_orders (id uuid, tenant_id text, source text, market_code text);
    CREATE TABLE commerce_payment_attempts (
      id uuid, tenant_id text, order_id uuid, provider text, provider_reference text,
      amount numeric, currency_code text, status text, created_at timestamptz DEFAULT now()
    );
    CREATE TABLE commerce_returns (
      id uuid, tenant_id text, order_id uuid, requested_refund_amount numeric,
      currency_code text, status text, refund_status text
    );
    CREATE TABLE commerce_operations_audit_events (
      tenant_id text, entity_type text, entity_id uuid, action text, metadata jsonb
    );
    INSERT INTO commerce_orders VALUES ('${orderId}', '${tenant}', 'preview', 'NG');
    INSERT INTO commerce_payment_attempts (id,tenant_id,order_id,provider,provider_reference,amount,currency_code,status)
      VALUES ('${attemptId}', '${tenant}', '${orderId}', 'kredal', 'pay_refund_test', 100, 'NGN', 'captured');
    INSERT INTO commerce_returns VALUES
      ('${first}', '${tenant}', '${orderId}', 60, 'NGN', 'approved', 'pending_provider'),
      ('${second}', '${tenant}', '${orderId}', 50, 'NGN', 'received', 'pending_provider');
  `);

  const actions: string[] = [];
  const run = (returnId: string | null, payment: object) => db.transaction(async tx => {
    const ordered = [];
    const wrapped = { query: (sql: string, values: unknown[]) => {
      ordered.push(sql);
      if (ordered.length === 1) assert.match(sql, /FROM commerce_orders[\s\S]+FOR UPDATE/);
      return tx.query(sql, values);
    } };
    return reserveOrVerifyKredalRefund(wrapped, tenant, {
      orderId, attemptId, returnId, payment, amountMinor: 1,
    }, async (client: typeof wrapped, tenantId: string, audit: {
      entityType: string; entityId: string; action: string; metadata: object;
    }) => {
      await client.query("INSERT INTO commerce_operations_audit_events VALUES ($1,$2,$3,$4,$5::jsonb)",
        [tenantId, audit.entityType, audit.entityId, audit.action, JSON.stringify(audit.metadata)]);
      actions.push(audit.action);
    });
  });

  const existingPending = { ...captured, refunds: [{ id: "rf_pending", status: "pending", amount_minor: 8000 }] };
  await assert.rejects(run(first, existingPending), { statusCode: 409, message: /awaiting reconciliation/ });
  const invalidTotal = { ...partial, refunded_minor: 0 };
  await assert.rejects(run(first, invalidTotal), { statusCode: 409, message: /cumulative/ });
  await assert.rejects(run(first, { ...captured, amount_minor: 12000 }), { statusCode: 409, message: /captured payment/ });
  assert.deepEqual(actions, []);

  const firstResult = await run(first, captured);
  assert.deepEqual(firstResult, { state: "reserved", amountMinor: 6000, idempotencyKey: `kredal-refund-${first}` });
  const retry = { ...firstResult, state: "pending", retryAllowed: true };
  // The first provider call was rejected or the worker stopped after the reservation.
  // Both retries must use the exact amount and key of that reservation.
  assert.deepEqual(await run(first, captured), retry);
  const failed = { ...captured, refunds: [{ id: "rf_failed", status: "failed", amount_minor: 6000 }] };
  assert.deepEqual(await run(first, failed), retry);
  const inFlight = { ...captured, refunds: [{ id: "rf_in_flight", status: "pending", amount_minor: 6000 }] };
  assert.deepEqual(await run(first, inFlight), { ...retry, retryAllowed: false });
  assert.deepEqual(actions, ["kredal_refund.reserved"]);
  await assert.rejects(run(second, captured), { statusCode: 409, message: /awaiting provider confirmation/ });
  await assert.rejects(run(null, captured), { statusCode: 409, message: /awaiting provider confirmation/ });
  assert.deepEqual(await run(first, partial), { state: "confirmed" });
  assert.deepEqual(await run(first, partial), { state: "confirmed" });
  await assert.rejects(run(first, captured), { statusCode: 409, message: /awaiting reconciliation/ });
  await assert.rejects(run(second, partial), { statusCode: 409, message: /remaining captured payment/ });
  await assert.rejects(run(second, captured), { statusCode: 409, message: /awaiting reconciliation/ });

  const remaining = await run(null, partial);
  assert.equal(remaining.state, "reserved");
  assert.equal(remaining.amountMinor, 4000);
  const fullyRefunded = {
    ...partial, payment_state: "refunded", refunded_minor: 10000,
    refunds: [...partial.refunds, succeeded("rf_2", 4000)],
  };
  assert.deepEqual(await run(null, fullyRefunded), { state: "confirmed" });
  await assert.rejects(run(second, fullyRefunded), { statusCode: 409, message: /remaining captured payment/ });
  assert.deepEqual(actions, ["kredal_refund.reserved", "kredal_refund.confirmed", "kredal_refund.reserved", "kredal_refund.confirmed"]);
});
