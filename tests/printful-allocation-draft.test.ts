import assert from "node:assert/strict";
import { createRequire as makeRequire } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import type { PrintfulOrderView } from "../lib/printful/printful";
import { readFileSync } from "node:fs";
import test from "node:test";
import { AllocationDraftError, assertPrintfulDraftItem, assertPrintfulDraftReference, ensurePrintfulDraft, type DraftDeps, type ReservedAllocation } from "../lib/printful/allocation-draft";
import { HAMMY_VARIANT_MAP } from "../lib/hammy-fulfilment-map";

const load = makeRequire(import.meta.url);
const KEY = "zv" + "a".repeat(30);
const mapped = HAMMY_VARIANT_MAP.find(item => item.markets.GB !== "off")!;

const reserved = (over: Partial<ReservedAllocation> = {}): ReservedAllocation => ({
  externalKey: KEY, printfulOrderId: null, state: "submitting", leaseHeld: false,
  order: { customerName: "Test Buyer", customerEmail: "buyer@example.com", deliveryAddress: { line1: "1 Test Street", city: "London", postcode: "N1 1AA", countryCode: "GB" } },
  item: { sku: mapped.sku, quantity: 1 }, ...over,
});

/** A tiny model of Zayvi's reservation + Printful: one stable key, one lease, one draft per key. */
function world(options: { loseReply?: boolean } = {}) {
  const printful = new Map<string, { id: number; state: string }>();
  let linked: number | null = null, leaseTaken = false, creates = 0, failures: string[] = [];
  const deps: DraftDeps = {
    reserve: async () => { const lease = leaseTaken; if (linked === null) leaseTaken = true; return reserved({ printfulOrderId: linked, leaseHeld: lease && linked === null }); },
    lookup: async key => { const found = printful.get(key); return found ? { id: found.id, state: found.state, shipments: [] } : null; },
    create: async input => {
      await Promise.resolve();
      creates += 1;
      printful.set(input.externalId, { id: 900 + creates, state: "draft" });
      if (options.loseReply) throw new Error("timeout");
      return { printfulOrderId: 900 + creates, status: "draft" };
    },
    attach: async id => { linked = id; leaseTaken = false; },
    recordFailure: async message => { failures.push(message); leaseTaken = false; },
  };
  return { deps, creates: () => creates, linked: () => linked, failures: () => failures };
}

test("simultaneous staff clicks create exactly one Printful draft", async () => {
  const w = world();
  const results = await Promise.allSettled([ensurePrintfulDraft(w.deps), ensurePrintfulDraft(w.deps)]);
  assert.equal(w.creates(), 1);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  const rejected = results.find(r => r.status === "rejected") as PromiseRejectedResult;
  assert.equal((rejected.reason as AllocationDraftError).statusCode, 409);
  assert.equal(w.linked(), 901);
});

test("a click after success returns the linked draft without creating another", async () => {
  const w = world();
  await ensurePrintfulDraft(w.deps);
  const again = await ensurePrintfulDraft(w.deps);
  assert.equal(again.how, "already-linked");
  assert.equal(w.creates(), 1);
});

test("timeout after Printful accepted the draft: the lookup attaches it and nothing is duplicated", async () => {
  const w = world({ loseReply: true });
  const outcome = await ensurePrintfulDraft(w.deps);
  assert.equal(outcome.how, "recovered-after-error");
  assert.equal(w.creates(), 1);
  assert.equal(w.linked(), 901);
});

test("a draft already at Printful under the key is attached, not recreated", async () => {
  const w = world();
  await w.deps.create({ externalId: KEY, recipient: {} as never, items: [] });
  const outcome = await ensurePrintfulDraft(w.deps);
  assert.equal(outcome.how, "found-existing");
  assert.equal(w.creates(), 1);
});

test("a failed submission is recorded and the next click can retry safely", async () => {
  const w = world();
  const failing: DraftDeps = { ...w.deps, create: async () => { throw new Error("down"); } };
  await assert.rejects(() => ensurePrintfulDraft(failing), /Nothing was charged/);
  assert.equal(w.failures().length, 1);
  const retry = await ensurePrintfulDraft(w.deps);
  assert.equal(retry.how, "created");
});

test("unmapped SKUs, non-UK addresses and incomplete addresses never reach Printful", async () => {
  for (const over of [
    { item: { sku: "NOT-MAPPED", quantity: 1 } },
    { order: { ...reserved().order, deliveryAddress: { ...reserved().order.deliveryAddress, countryCode: "NG" } } },
    { order: { ...reserved().order, deliveryAddress: { countryCode: "GB" } } },
  ]) {
    const w = world();
    const deps = { ...w.deps, reserve: async () => reserved(over) };
    await assert.rejects(() => ensurePrintfulDraft(deps), AllocationDraftError);
    assert.equal(w.creates(), 0);
  }
});

test("a product-level SKU resolves to the variant from the line's colour and size", async () => {
  const target = HAMMY_VARIANT_MAP.find(item => item.productId === mapped.productId && item.colour === mapped.colour && item.size === mapped.size)!;
  const w = world();
  let sent: { items: { variantId: number }[] } | null = null;
  const deps = { ...w.deps,
    reserve: async () => reserved({ item: { sku: target.productId, quantity: 2, selectedOptions: { color: target.colour, size: target.size } } }),
    create: async (input: { items: { variantId: number }[]; externalId: string }) => { sent = input; return w.deps.create(input as never); } };
  await ensurePrintfulDraft(deps);
  assert.equal(sent!.items[0].variantId, target.printfulVariantId);
  const missing = { ...w.deps, reserve: async () => reserved({ item: { sku: target.productId, quantity: 1, selectedOptions: { color: "Purple", size: target.size } } }) };
  await assert.rejects(() => ensurePrintfulDraft(missing), AllocationDraftError);
});

test("the stable key is 32 characters and differs per allocation", () => {
  const { printfulExternalKey } = load("../infra/lambda/printful-allocation.js");
  const a = printfulExternalKey("11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222");
  const b = printfulExternalKey("11111111-1111-1111-1111-111111111111", "33333333-3333-3333-3333-333333333333");
  assert.match(a, /^zv[0-9a-f]{30}$/);
  assert.notEqual(a, b);
  assert.equal(a, printfulExternalKey("11111111-1111-1111-1111-111111111111".toUpperCase(), "22222222-2222-2222-2222-222222222222"));
});

test("source guards: paid-only, order locked first, ownership joins, no confirm or charge", () => {
  const lambda = readFileSync("infra/lambda/printful-allocation.js", "utf8");
  assert.match(lambda, /payment_status !== "paid"/);
  assert.ok(lambda.indexOf("FROM commerce_orders") < lambda.indexOf("FROM commerce_fulfilment_allocations a"));
  assert.match(lambda, /p\.order_id = \$3/);
  assert.match(lambda, /supplier_code = 'PRINTFUL'/);
  const route = readFileSync("app/api/admin/orders/[id]/fulfilment-plan/allocations/[allocationId]/printful/route.ts", "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.match(route, /hasAdminSession/);
  assert.doesNotMatch(route, /confirm\s*[=:]\s*true|\/confirm/);
  const migration = readFileSync("database/migrations/0038_printful_allocation_orders.sql", "utf8");
  assert.match(migration, /UNIQUE INDEX[\s\S]*printful_external_key/);
  assert.match(migration, /UNIQUE INDEX[\s\S]*printful_order_id/);
});

test("linking accepts only a matching unsubmitted Printful draft", () => {
  const order: PrintfulOrderView = {
    id: 1101, externalId: "ZV-TEST-1234", status: "draft",
    items: [{
      variantId: mapped.printfulVariantId, name: "Mapped item", quantity: 1,
      files: [{ type: mapped.placement, status: "ok", position: null, filename: "", previewUrl: null }],
    }],
  };
  assert.doesNotThrow(() => assertPrintfulDraftReference(order, "ZV-TEST-1234"));
  assert.doesNotThrow(() => assertPrintfulDraftItem(order, reserved()));
  assert.throws(() => assertPrintfulDraftReference({ ...order, status: "pending" }, "ZV-TEST-1234"), AllocationDraftError);
  assert.throws(() => assertPrintfulDraftReference(order, "ZV-DIFFERENT"), AllocationDraftError);
  assert.throws(() => assertPrintfulDraftItem(order, reserved({ item: { sku: mapped.sku, quantity: 2 } })), AllocationDraftError);
  assert.throws(() => assertPrintfulDraftItem({ ...order, items: [{ ...order.items[0], variantId: 9 }] }, reserved()), AllocationDraftError);
});

test("the application can manage only its own tenant's Printful shipment records", async () => {
  const db = new PGlite();
  const tenant = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";
  try {
    await db.exec(`
      CREATE ROLE zayvi_app NOLOGIN;
      CREATE TABLE commerce_printful_shipments (tenant_id uuid, shipment integer);
      INSERT INTO commerce_printful_shipments VALUES ('${tenant}',1), ('${other}',2);
    `);
    await db.exec(readFileSync("database/migrations/0041_printful_shipment_access.sql", "utf8"));
    await db.exec("SET ROLE zayvi_app");
    assert.deepEqual((await db.query("SELECT shipment FROM commerce_printful_shipments")).rows, []);
    await db.query("SELECT set_config('app.tenant_id', $1, false)", [tenant]);
    assert.deepEqual((await db.query("SELECT shipment FROM commerce_printful_shipments")).rows, [{ shipment: 1 }]);
    await db.query("UPDATE commerce_printful_shipments SET shipment=3");
    assert.deepEqual((await db.query("SELECT shipment FROM commerce_printful_shipments")).rows, [{ shipment: 3 }]);
    await assert.rejects(db.query("INSERT INTO commerce_printful_shipments VALUES ($1, 4)", [other]), /row-level security/);
  } finally {
    await db.close();
  }
});
