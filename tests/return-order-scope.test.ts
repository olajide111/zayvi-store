import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { PGlite } from "@electric-sql/pglite";

test("order-linked returns are selected within the tenant before the workspace limit", async () => {
  const source = readFileSync("infra/lambda/index.js", "utf8");
  const listSource = source.slice(source.indexOf("const returnNeedsRefundMatch ="), source.indexOf("async function getReturn("));
  const olderOrderId = "24485ab8-4c99-4166-8c66-b5dd44bf4bd8";
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE commerce_orders (
        id uuid, tenant_id text, order_number text, customer_name text,
        customer_email text, market_code text, PRIMARY KEY (id)
      );
      CREATE TABLE commerce_returns (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id text, order_id uuid,
        return_number text, status text, reason text, review_note text, inspection_note text,
        refund_status text, requested_refund_amount numeric, currency_code text,
        requested_at timestamp, approved_at timestamp, rejected_at timestamp,
        received_at timestamp, completed_at timestamp, updated_at timestamp, created_at timestamp
      );
      CREATE TABLE commerce_operations_audit_events (
        tenant_id text, entity_id uuid, entity_type text, action text, metadata jsonb
      );
      CREATE TABLE commerce_return_items (
        tenant_id text, return_id uuid, quantity_requested int,
        quantity_received int, quantity_restocked int
      );
      INSERT INTO commerce_orders (id, tenant_id, market_code)
      VALUES ('${olderOrderId}', 'tenant', 'GB'), ('8f76b4c6-77ee-41b6-bedd-cb5b62f0f5fe', 'other', 'GB'),
             ('ac92204e-8435-4089-900d-8708fec0b587', 'tenant', 'NG');
      INSERT INTO commerce_returns (tenant_id, order_id, return_number, created_at)
      VALUES ('tenant', '${olderOrderId}', 'OLDER', '2026-01-01'),
             ('other', '8f76b4c6-77ee-41b6-bedd-cb5b62f0f5fe', 'PRIVATE', '2026-10-01');
      INSERT INTO commerce_returns (tenant_id, order_id, return_number, created_at)
      SELECT 'tenant', 'ac92204e-8435-4089-900d-8708fec0b587', 'NEW-' || n, '2026-10-01'
      FROM generate_series(1, 250) AS n;
      UPDATE commerce_returns
      SET status = CASE return_number WHEN 'NEW-1' THEN 'cancelled' WHEN 'NEW-3' THEN 'requested' ELSE 'received' END,
          refund_status = CASE return_number WHEN 'OLDER' THEN 'partially_refunded' ELSE 'pending_provider' END,
          requested_refund_amount = 15, updated_at = created_at
      WHERE return_number IN ('OLDER', 'PRIVATE', 'NEW-1', 'NEW-2', 'NEW-3', 'NEW-4');
      INSERT INTO commerce_operations_audit_events
      SELECT tenant_id, id, 'return', 'return.refund_reconciled',
             CASE return_number WHEN 'NEW-2' THEN '{"providerRefundReference":"MATCHED"}'::jsonb ELSE '{}'::jsonb END
      FROM commerce_returns WHERE return_number IN ('NEW-2', 'OLDER');
    `);
    const listReturns = runInNewContext(listSource + "\nlistReturns", {
      getPool: () => ({ connect: async () => ({ release() {} }) }),
      withTenant: (_client: unknown, work: (tx: unknown, tenant: string) => unknown) => work(db, "tenant"),
    });
    const recent = await listReturns();
    assert.equal(recent.length, 250);
    assert.ok(recent.every((item: { returnNumber: string }) => item.returnNumber.startsWith("NEW-")));
    const scoped = await listReturns(olderOrderId);
    assert.deepEqual(Array.from(scoped, (item: { returnNumber: string }) => item.returnNumber), ["OLDER"]);
    const refundQueue = await listReturns(null, true);
    assert.deepEqual(Array.from(refundQueue, (item: { returnNumber: string }) => item.returnNumber), ["OLDER", "NEW-4"]);
    const scopedRefundQueue = await listReturns(olderOrderId, true);
    assert.deepEqual(Array.from(scopedRefundQueue, (item: { returnNumber: string }) => item.returnNumber), ["OLDER"]);
    await assert.rejects(listReturns("invalid"), { statusCode: 400 });
  } finally {
    await db.close();
  }
});

test("return refund matching requires exact provider evidence and rejects reuse", async () => {
  const source = readFileSync("infra/lambda/index.js", "utf8");
  const start = source.indexOf("function matchKredalReturnRefund(");
  const end = source.indexOf("\nasync function ", source.indexOf("async function updateReturn(") + 1);
  const orderId = "24485ab8-4c99-4166-8c66-b5dd44bf4bd8";
  const returnId = "8f76b4c6-77ee-41b6-bedd-cb5b62f0f5fe";
  const refund = { id: "REF-1", status: "succeeded", amount_minor: 1500, currency: "NGN" };
  const attempt = { provider_reference: "PAY-1", provider_payload: { id: "PAY-1", currency: "NGN", refunds: [refund] } };
  let previous: object[] = [];
  let order = { order_id: orderId, status: "received", currency_code: "NGN", market_code: "NG", source: "preview", requested_refund_amount: "15.00" };
  let attempts: object[] = [attempt];
  let recorded: Record<string, unknown> | undefined;
  const result = (rows: object[]) => ({ rows, rowCount: rows.length });
  const tx = {
    async query(sql: string) {
      if (sql.includes("JOIN commerce_orders")) return result([order]);
      if (sql.includes("FROM commerce_operations_audit_events")) return result(previous);
      if (sql.includes("FROM commerce_payment_attempts")) return result(attempts);
      assert.match(sql, /SET refund_status = 'refunded'/);
      return result([]);
    },
  };
  const { updateReturn, matchKredalReturnRefund } = runInNewContext(
    source.slice(start, end) + "\n({ updateReturn, matchKredalReturnRefund })",
    {
      getPool: () => ({ connect: async () => ({ release() {} }) }),
      withTenant: (_: unknown, work: (tx: unknown, tenant: string) => unknown) => work(tx, "tenant"),
      recordOperationsAudit: (_tx: unknown, _tenant: string, event: { metadata: Record<string, unknown> }) => { recorded = event.metadata; },
      getReturn: () => ({}),
    }
  );
  assert.equal(matchKredalReturnRefund(attempt, "REF-1", "NGN", 1499), false);
  assert.equal(matchKredalReturnRefund(attempt, "REF-1", "GBP", 1500), false);
  assert.equal(matchKredalReturnRefund({ ...attempt, provider_reference: "PAY-2" }, "REF-1", "NGN", 1500), false);
  const reconcile = () => updateReturn(returnId, { action: "reconcile_refund", providerRefundReference: "REF-1" });
  refund.status = "pending";
  await assert.rejects(reconcile(), { statusCode: 409 });
  refund.status = "succeeded";
  await reconcile();
  assert.equal(recorded?.providerRefundReference, "REF-1");
  assert.equal(recorded?.amountMinor, 1500);
  previous = [{ entity_id: "other-return", reference: "REF-1" }];
  await assert.rejects(reconcile(), { statusCode: 409 });
  previous = [{ entity_id: returnId, reference: "REF-1" }];
  recorded = undefined;
  await reconcile();
  assert.equal(recorded, undefined);

  previous = [];
  order = { ...order, market_code: "GB", currency_code: "GBP" };
  attempts = [{ provider_reference: "SQ-PAY", provider_payload: { mode: "sandbox" } }];
  const square = { reference: "SQ-REFUND", paymentId: "SQ-PAY", currency: "GBP", amountMinor: 1500 };
  const reconcileSquare = (evidence: object) => updateReturn(returnId, {
    action: "reconcile_refund", providerRefundReference: "SQ-REFUND", verifiedSquareRefund: evidence,
  });
  await assert.rejects(reconcileSquare({ ...square, paymentId: "WRONG" }), { statusCode: 409 });
  await assert.rejects(reconcileSquare({ ...square, amountMinor: 1499 }), { statusCode: 409 });
  order.source = "storefront";
  await assert.rejects(reconcileSquare(square), { statusCode: 409 });
  order.source = "preview";
  await reconcileSquare(square);
  assert.equal((recorded as Record<string, unknown> | undefined)?.provider, "square");
  assert.equal((recorded as Record<string, unknown> | undefined)?.providerPaymentReference, "SQ-PAY");
});
