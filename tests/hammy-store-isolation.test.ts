import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire as makeRequire } from "node:module";
import { test } from "node:test";
import { hammyCatalogueUuid } from "../lib/hammy-catalogue-ids";
import { buildHammyCatalogueSeed } from "../lib/hammy-store-catalogue";
import { orderStoreForRequest, paymentStoreIdForOrder } from "../lib/store-payment-scope";

const load = makeRequire(import.meta.url);
const { normalizeOrderStoreSlug, productBelongsToStore, MAIN_CATALOGUE_ONLY_SQL } = load("../infra/lambda/store-scope.js");
const { provisionHammyStore, validateSeed } = load("../infra/lambda/hammy-store.js");

const MAIN = { id: "store-main", slug: "main" };
const HAMMY = { id: "store-hammy", slug: "hammy" };
const olaProduct = { product_id: "11111111-1111-4111-8111-111111111111", store_id: "store-main" };
const legacyProduct = { product_id: "22222222-2222-4222-8222-222222222222", store_id: null };
const hammyProduct = { product_id: hammyCatalogueUuid("hammy-print-build-slowly-tee"), store_id: "store-hammy" };

test("Hammy product ids are stable, valid version 5 UUIDs, and different for each product", () => {
  const seed = buildHammyCatalogueSeed();
  const ids = seed.products.map(p => p.uuid);
  assert.equal(new Set(ids).size, 5);
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(hammyCatalogueUuid("hammy-print-build-slowly-tee"), hammyCatalogueUuid("hammy-print-build-slowly-tee"));
});

test("the catalogue seed is the five real products, 50 sellable UK variants, priced like the shop, and passes backend validation", () => {
  const seed = buildHammyCatalogueSeed();
  assert.equal(seed.products.length, 5);
  assert.equal(seed.products.reduce((n, p) => n + p.variants.length, 0), 50);
  assert.deepEqual(seed.products.map(p => p.priceGbp), [28, 55, 38, 30, 32]);
  assert.equal(validateSeed(seed).length, 5);
  assert.throws(() => validateSeed({ products: [] }), /catalogue/);
  assert.throws(() => validateSeed({ products: [{ ...seed.products[0], priceGbp: -1 }] }), /not valid/);
  assert.throws(() => validateSeed({ products: [{ ...seed.products[0], uuid: "not-a-uuid" }] }), /not valid/);
  assert.throws(() => validateSeed({ products: [{ ...seed.products[0], variants: [{ sku: "HAM-X-1", colour: "Nope", size: "S" }] }] }), /not valid/);
});

test("Ola's store cannot sell Hammy products, and Hammy cannot sell Ola's", () => {
  assert.equal(productBelongsToStore(olaProduct, MAIN), true);
  assert.equal(productBelongsToStore(legacyProduct, MAIN), true, "rows from before stores were recorded stay with main");
  assert.equal(productBelongsToStore(hammyProduct, MAIN), false);
  assert.equal(productBelongsToStore(hammyProduct, HAMMY), true);
  assert.equal(productBelongsToStore(olaProduct, HAMMY), false);
  assert.equal(productBelongsToStore(legacyProduct, HAMMY), false, "an unowned row is never Hammy's");
  assert.equal(productBelongsToStore(undefined, HAMMY), false);
});

test("only known stores are accepted by the order backend", () => {
  assert.equal(normalizeOrderStoreSlug(undefined), "main");
  assert.equal(normalizeOrderStoreSlug("hammy"), "hammy");
  for (const bad of ["Main", "hammy ", "other", 5, {}]) assert.throws(() => normalizeOrderStoreSlug(bad), /Unknown store/);
});

test("the server decides the store: Hammy orders need staff, and the host cannot be mixed with another store", () => {
  const ola = "preview.zayvi.store", review = "hammy.preview.zayvi.store";
  assert.deepEqual(orderStoreForRequest({ host: ola, requested: undefined, isStaff: false }), { ok: true, storeSlug: "main" });
  assert.deepEqual(orderStoreForRequest({ host: ola, requested: "hammy", isStaff: true }), { ok: true, storeSlug: "hammy" });
  const visitor = orderStoreForRequest({ host: ola, requested: "hammy", isStaff: false });
  assert.equal(visitor.ok, false); assert.equal(visitor.ok === false && visitor.status, 403);
  assert.equal(orderStoreForRequest({ host: review, requested: undefined, isStaff: false }).ok, false);
  assert.equal(orderStoreForRequest({ host: review, requested: "main", isStaff: true }).ok, false);
  assert.equal(orderStoreForRequest({ host: ola, requested: "evil", isStaff: true }).ok, false);
  assert.equal(orderStoreForRequest({ host: null, requested: undefined, isStaff: false }).ok, true, "no host still means Ola, never Hammy");
});

test("payment is decided by the store that owns the order", () => {
  assert.equal(paymentStoreIdForOrder("main"), "ola");
  assert.equal(paymentStoreIdForOrder(undefined), "ola");
  assert.equal(paymentStoreIdForOrder("hammy"), "hammy");
  assert.equal(paymentStoreIdForOrder("surprise"), null);
});

type Call = { sql: string; params: unknown[] };
function fakeTx(options: { foreignListing?: boolean } = {}) {
  const calls: Call[] = [];
  return {
    calls,
    async query(sql: string, params: unknown[]) {
      calls.push({ sql, params });
      if (/ensure_store/.test(sql)) return { rowCount: 1, rows: [{ id: "store-hammy" }] };
      if (/INSERT INTO tenant_catalogue_products/.test(sql)) return options.foreignListing ? { rowCount: 0, rows: [] } : { rowCount: 1, rows: [{ id: "tcp-" + calls.length, inserted: true }] };
      return { rowCount: 1, rows: [] };
    },
  };
}

test("provisioning creates only Hammy's store, GB-only, and lists products under that store", async () => {
  const tx = fakeTx();
  const result = await provisionHammyStore(tx, "tenant-1", buildHammyCatalogueSeed());
  assert.deepEqual({ slug: result.slug, products: result.products, markets: result.markets }, { slug: "hammy", products: 5, markets: ["GB"] });
  const store = tx.calls.find(c => /ensure_store/.test(c.sql))!;
  assert.deepEqual(store.params, ["tenant-1"]);
  assert.equal(tx.calls.some(c => /(INSERT INTO|UPDATE|DELETE FROM) stores/.test(c.sql)), false, "the Lambda never writes to stores itself");
  assert.equal(tx.calls.filter(c => /INSERT INTO tenant_catalogue_products/.test(c.sql)).every(c => c.params[1] === "store-hammy"), true);
  assert.equal(tx.calls.filter(c => /INSERT INTO catalogue_product_variants/.test(c.sql)).length, 50);
  for (const c of tx.calls) assert.doesNotMatch(c.sql, /slug = 'main'|DELETE|TRUNCATE/i);
  const markets = tx.calls.filter(c => /INSERT INTO tenant_product_markets/.test(c.sql));
  assert.equal(markets.length, 5); for (const m of markets) assert.match(m.sql, /'GB'[\s\S]*'GBP'/);
});

test("provisioning twice is safe (every write is an upsert) and refuses to take over another store's listing", async () => {
  const sqls = fakeTx(); await provisionHammyStore(sqls, "t", buildHammyCatalogueSeed());
  for (const c of sqls.calls.filter(call => /^\s*INSERT/.test(call.sql))) assert.match(c.sql, /ON CONFLICT/, c.sql.slice(0, 60));
  await assert.rejects(provisionHammyStore(fakeTx({ foreignListing: true }), "t", buildHammyCatalogueSeed()), /different store/);
});

test("the order backend and product list are wired to the store scope", () => {
  const lambda = readFileSync("infra/lambda/index.js", "utf8");
  assert.match(lambda, /slug = \$2 AND status = 'active'/);
  assert.match(lambda, /\.filter\(\(row\) => productBelongsToStore\(row, orderStore\)\)/);
  assert.match(lambda, /\$\{MAIN_CATALOGUE_ONLY_SQL\}/);
  assert.match(MAIN_CATALOGUE_ONLY_SQL, /other_store\.slug <> 'main'/);
  assert.match(lambda, /\/stores\/hammy\/provision/);
  const square = readFileSync("app/api/storefront/checkout/square/route.ts", "utf8");
  assert.ok(square.includes("paymentStoreIdForOrder(draft.storeSlug)"));
  assert.ok(square.indexOf("resolveCheckoutConnection(") < square.indexOf("createSquareSandboxLink("));
  const orders = readFileSync("app/api/storefront/orders/route.ts", "utf8");
  assert.ok(orders.includes("orderStoreForRequest(") && orders.includes("storeSlug: store.storeSlug"));
  assert.ok(readFileSync("app/api/admin/hammy/provision/route.ts", "utf8").includes("hasAdminSession"));
});
