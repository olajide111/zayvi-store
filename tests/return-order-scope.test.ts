import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { PGlite } from "@electric-sql/pglite";

test("order-linked returns are selected within the tenant before the workspace limit", async () => {
  const source = readFileSync("infra/lambda/index.js", "utf8");
  const listSource = source.slice(source.indexOf("async function listReturns("), source.indexOf("async function getReturn("));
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
    await assert.rejects(listReturns("invalid"), { statusCode: 400 });
  } finally {
    await db.close();
  }
});
