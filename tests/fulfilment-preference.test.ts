import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyFulfilmentExecution } from "../infra/lambda/fulfilment-execution";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync("infra/lambda/index.js", "utf8");
const planner = source.slice(source.indexOf("async function generateFulfilmentPlan"), source.indexOf("async function approveFulfilmentPlan"));
const orderId = "5c8d940a-5e6f-4be0-b36d-627d79a72bb8";

test("fulfilment respects strict choices and only uses the order market", async () => {
  for (const scenario of [
    { preference: "own_stock", market: "GB", stock: false, expected: null, sources: ["stock"] },
    { preference: "supplier_fulfilled", market: "NG", stock: true, expected: "supplier", sources: ["supplier"] },
    { preference: "hybrid", market: "GB", stock: true, expected: "own_stock", sources: ["stock"] },
    { preference: "hybrid", market: "NG", stock: false, expected: "supplier", sources: ["stock", "supplier"] },
    { preference: null, market: "GB", stock: true, expected: "own_stock", sources: ["stock"] },
  ]) {
    const lookups: string[] = [];
    let allocation: unknown;
    const currency = scenario.market === "GB" ? "GBP" : "NGN";
    const result = (rows: object[]) => ({ rowCount: rows.length, rows });
    const tx = {
      async query(sql: string, values: unknown[]) {
        if (sql.includes("FROM commerce_orders")) return result([{ store_id: "store", market_code: scenario.market }]);
        if (sql.includes("SELECT id, status FROM commerce_fulfilment_plans")) return result([]);
        if (sql.includes("FROM commerce_order_items")) {
          assert.deepEqual(Array.from(values), ["tenant", orderId, "store"]);
          assert.match(sql, /COALESCE\(oi.selected_options->>'fulfilmentPreference'/);
          return result([{ id: "item", tenant_catalogue_product_id: "product", quantity: 2, unit_price: 10, currency_code: currency, fulfilment_preference: scenario.preference }]);
        }
        if (sql.includes("INSERT INTO commerce_fulfilment_plans")) return result([{ id: "plan" }]);
        if (sql.includes("FROM commerce_inventory_locations")) {
          lookups.push("stock");
          assert.deepEqual(Array.from(values), ["tenant", "store", scenario.market, "product", 2]);
          return result(scenario.stock ? [{ id: "stock", on_hand: 4, reserved: 1, safety_stock: 1 }] : []);
        }
        if (sql.includes("FROM commerce_supplier_offers")) {
          lookups.push("supplier");
          assert.deepEqual(Array.from(values).slice(2), [scenario.market, currency, 10, 2, scenario.preference]);
          assert.match(sql, /so.fulfilment_model = 'supplier_fulfilled'/);
          return result([{ id: "offer", unit_cost: 4, lead_time_days: 1, stock_status: "in_stock" }]);
        }
        if (sql.includes("INSERT INTO commerce_fulfilment_allocations")) {
          allocation = values[3];
          return result([]);
        }
        assert.match(sql, /UPDATE commerce_fulfilment_plans/);
        return result([]);
      },
    };
    const generate = runInNewContext(planner + "\ngenerateFulfilmentPlan", {
      getPool: () => ({ connect: async () => ({ release() {} }) }),
      withTenant: (_client: unknown, work: (tx: unknown, tenant: string) => unknown) => work(tx, "tenant"),
    });
    const plan = await generate(orderId);
    assert.deepEqual(lookups, scenario.sources);
    assert.equal(allocation ?? null, scenario.expected);
    assert.equal(plan.complete, scenario.expected !== null);
    if (!plan.complete) assert.match(plan.blockedItems[0].reason, /^Own stock only/);
  }
});

const executionWorkflow = source.slice(
  source.indexOf("async function requireUndispatchedPlan"),
  source.indexOf("async function updateSupplierVerification")
);

function executeWorkflow(query: (sql: string, values: unknown[]) => Promise<unknown>) {
  return runInNewContext(executionWorkflow + "\n({ generateFulfilmentPlan, cancelFulfilmentPlan, updateFulfilmentExecution })", {
    getPool: () => ({ connect: async () => ({ release() {} }) }),
    withTenant: (_client: unknown, work: (tx: unknown, tenant: string) => unknown) => work({ query }, "tenant"),
    applyFulfilmentExecution,
  });
}

test("a shipped allocation prevents cancellation and legacy plan regeneration", async () => {
  for (const operation of ["cancelFulfilmentPlan", "generateFulfilmentPlan"]) {
    const calls: string[] = [];
    const workflow = executeWorkflow(async (sql, values) => {
      calls.push(sql);
      if (sql.includes("FROM commerce_orders")) return { rowCount: 1, rows: [{ id: orderId }] };
      if (sql.includes("FROM commerce_fulfilment_plans")) {
        return { rowCount: 1, rows: [{ id: "plan", status: operation === "cancelFulfilmentPlan" ? "approved" : "cancelled" }] };
      }
      assert.match(sql, /dispatched_at IS NOT NULL/);
      assert.deepEqual(Array.from(values), ["tenant", "plan"]);
      return { rowCount: 1, rows: [{}] };
    });
    await assert.rejects(workflow[operation](orderId), { statusCode: 409, message: /shipped items/ });
    assert.match(calls[0], /FROM commerce_orders[\s\S]+FOR UPDATE/);
    assert.equal(calls.length, 3);
  }
});

test("dispatch requires recorded evidence and delivery preserves that evidence", async () => {
  const allocationId = "aa717312-d44a-44ef-82fc-812c327d180a";
  let shipped = false;
  let writes = 0;
  const workflow = executeWorkflow(async (sql, values) => {
    if (sql.includes("FROM commerce_orders")) {
      return { rowCount: 1, rows: [{ payment_status: "paid", source: "storefront" }] };
    }
    if (sql.includes("JOIN commerce_fulfilment_plans")) {
      return { rowCount: 1, rows: [{
        id: allocationId, source_type: "supplier", fulfilment_plan_id: "plan",
        plan_status: "approved", execution_status: shipped ? "dispatched" : "pending",
      }] };
    }
    if (sql.includes("execution_status = 'dispatched'")) {
      writes++;
      shipped = true;
      assert.deepEqual(Array.from(values), ["Own delivery", "DRIVER-001", "tenant", allocationId]);
    } else if (sql.includes("execution_status = 'delivered'")) {
      writes++;
      assert.match(sql, /carrier = COALESCE\(\$1, carrier\)/);
      assert.match(sql, /tracking_number = COALESCE\(\$2, tracking_number\)/);
      assert.deepEqual(Array.from(values), [null, null, "tenant", allocationId]);
    }
    return { rowCount: 1, rows: [{ remaining: 1 }] };
  });
  const update = (details: object) => workflow.updateFulfilmentExecution(orderId, allocationId, details);
  await assert.rejects(update({ action: "dispatch", carrier: "Own delivery", trackingNumber: "   " }), { statusCode: 400 });
  assert.equal(writes, 0);
  await update({ action: "dispatch", carrier: " Own delivery ", trackingNumber: " DRIVER-001 " });
  await assert.rejects(update({ action: "dispatch", carrier: "Own delivery", trackingNumber: "DRIVER-001" }), { statusCode: 409 });
  await update({ action: "deliver", carrier: "Other", trackingNumber: "NEW-001" });
  assert.equal(writes, 2);
});


test("an admin cannot dispatch a cancelled order", async () => {
  const workflow = executeWorkflow(async sql => {
    assert.match(sql, /FROM commerce_orders/);
    return { rowCount: 1, rows: [{ payment_status: "paid", source: "storefront", order_status: "cancelled" }] };
  });
  await assert.rejects(workflow.updateFulfilmentExecution(
    orderId, "aa717312-d44a-44ef-82fc-812c327d180a",
    { action: "dispatch", carrier: "Own delivery", trackingNumber: "DRIVER-001" },
  ), { statusCode: 409, message: /Cancelled orders/ });
});
