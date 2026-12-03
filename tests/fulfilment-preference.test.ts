import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
