import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire as makeRequire } from "node:module";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { buildHammyCatalogueSeed } from "../lib/hammy-store-catalogue";

const load = makeRequire(import.meta.url);
const { provisionHammyStore } = load("../infra/lambda/hammy-store.js");
const { MAIN_CATALOGUE_ONLY_SQL } = load("../infra/lambda/store-scope.js");
const { readHammyAdoptionInventory } = load("../infra/lambda/hammy-adoption-inventory.js");

const tenant = "11111111-1111-4111-8111-111111111111";
const otherTenant = "99999999-9999-4999-8999-999999999999";
const migration = (name: string) => readFileSync(`database/migrations/${name}`, "utf8").replace("CREATE EXTENSION IF NOT EXISTS pgcrypto;", "");
type InventorySnapshot = {
  listingCount: number;
  markets: string[];
  testOrders: number;
  otherOrders: number;
  ordersWithPayment: number;
  paymentAttempts: number;
  listings: { productId: string; listingId: string; sku: string; ukPrice: string; ukPublication: string;
    activeVariants: number; activeOffers: number; inventoryRecords: number }[];
};
// The grants the application role really has today (the tail of migration 0004).
const appGrants = "GRANT" + readFileSync("database/migrations/0004_preview_catalogue_seed.sql", "utf8").split("\nGRANT").slice(1).join("\nGRANT").replace(/COMMIT;\s*$/, "");

test("Hammy provisioning works under the application role with row security on, and stays narrow", async (t) => {
  const db = new PGlite();
  await db.waitReady;
  try {
    await db.exec("CREATE ROLE zayvi_app NOLOGIN NOSUPERUSER NOBYPASSRLS; CREATE ROLE unrelated NOLOGIN NOSUPERUSER NOBYPASSRLS;");
    for (const file of ["0001_multi_tenant_foundation.sql", "0003_catalogue_market_foundation.sql", "0005_orders_customers.sql",
      "0006_order_idempotency_payments.sql", "0011_inventory_ledger.sql", "0012_supplier_registry.sql", "0026_storefront_content.sql",
      "0027_storefront_markets.sql"]) await db.exec(migration(file));
    await db.exec(`GRANT USAGE ON SCHEMA public TO zayvi_app; ${appGrants}`);
    await db.exec(`INSERT INTO tenants (id, name, slug, status) VALUES ('${tenant}', 'Zayvi', 'zayvi', 'active'), ('${otherTenant}', 'Other', 'other', 'active');
      SELECT set_config('app.tenant_id', '${tenant}', false);
      INSERT INTO stores (tenant_id, name, slug, status, default_market_code, storefront_market_codes) VALUES ('${tenant}', 'Main', 'main', 'active', 'GB', ARRAY['GB','NG']);
      INSERT INTO catalogue_products (id, slug, name, lifecycle_status) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'ola-mug', 'Ola mug', 'active');
      INSERT INTO tenant_catalogue_products (tenant_id, store_id, product_id, status) SELECT '${tenant}', id, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'active' FROM stores WHERE slug = 'main';`);

    const asApp = async <T>(work: () => Promise<T>) => {
      await db.exec(`SET ROLE zayvi_app; SELECT set_config('app.tenant_id', '${tenant}', false);`);
      try { return await work(); } finally { await db.exec("RESET ROLE"); }
    };
    const tx = { async query(sql: string, params: unknown[] = []) { const r = await db.query<Record<string, unknown>>(sql, params); return { rows: r.rows, rowCount: r.rows.length }; } };
    const seed = buildHammyCatalogueSeed();

    await t.test("before the fix the application role cannot write to stores (the failure seen in Preview)", async () => {
      await asApp(async () => {
        assert.equal(await readHammyAdoptionInventory(tx, tenant), null);
        await assert.rejects(provisionHammyStore(tx, tenant, seed), /permission denied|function .* does not exist|schema .* does not exist/i);
        await assert.rejects(db.query("INSERT INTO stores (tenant_id, name, slug) VALUES ($1, 'x', 'x')", [tenant]), /permission denied for table stores/);
      });
    });

    await db.exec(migration("0039_hammy_store_provisioning.sql"));

    await t.test("with migration 0039 provisioning succeeds as the application role, and twice is safe", async () => {
      const first: { products: number; storeId: string } = await asApp(() => provisionHammyStore(tx, tenant, seed));
      const second: { storeId: string; newlyListed: number } = await asApp(() => provisionHammyStore(tx, tenant, seed));
      assert.equal(first.products, 5); assert.equal(second.storeId, first.storeId); assert.equal(second.newlyListed, 0);
      const counts = (await db.query<{ stores: number; products: number; variants: number }>(
        `SELECT (SELECT count(*) FROM stores WHERE slug = 'hammy')::int stores,
                (SELECT count(*) FROM tenant_catalogue_products WHERE store_id = $1)::int products,
                (SELECT count(*) FROM catalogue_product_variants)::int variants`, [first.storeId])).rows[0];
      assert.deepEqual(counts, { stores: 1, products: 5, variants: 50 });
      const store = (await db.query<{ storefront_market_codes: string[]; status: string; default_market_code: string }>("SELECT storefront_market_codes, status, default_market_code FROM stores WHERE slug = 'hammy'")).rows[0];
      assert.deepEqual(store.storefront_market_codes, ["GB"]); assert.equal(store.status, "active");
    });

    await t.test("Ola's store and catalogue are unchanged and Hammy rows stay out of Ola's product list", async () => {
      const main = (await db.query<{ storefront_market_codes: string[] }>("SELECT storefront_market_codes FROM stores WHERE slug = 'main'")).rows[0];
      assert.deepEqual(main.storefront_market_codes, ["GB", "NG"]);
      const listed = await asApp(async () => (await db.query<{ slug: string }>(
        `SELECT cp.slug FROM tenant_catalogue_products tcp JOIN catalogue_products cp ON cp.id = tcp.product_id
         WHERE tcp.tenant_id = $1 ${MAIN_CATALOGUE_ONLY_SQL}`, [tenant])).rows);
      assert.deepEqual(listed.map(r => r.slug), ["ola-mug"]);
      const hammyOwned = (await db.query<{ n: number }>("SELECT count(*)::int n FROM tenant_catalogue_products tcp JOIN stores s ON s.id = tcp.store_id WHERE s.slug = 'hammy'")).rows[0].n;
      assert.equal(hammyOwned, 5);
    });

    await t.test("the adoption inventory returns existing catalogue identifiers and only Hammy's operational records", async () => {
      await db.exec(`INSERT INTO commerce_orders (tenant_id, store_id, order_number, market_code, currency_code, customer_name, customer_email,
        subtotal, total, source, payment_status)
        SELECT tenant_id, id, 'TEST-' || slug, 'GB', 'GBP', 'Test only', 'test@example.invalid', 10, 10,
          CASE WHEN slug = 'hammy' THEN 'preview' ELSE 'storefront' END,
          CASE WHEN slug = 'hammy' THEN 'unpaid' ELSE 'paid' END FROM stores;
        INSERT INTO commerce_payment_attempts (tenant_id, order_id, provider, idempotency_key, amount, currency_code)
        SELECT tenant_id, id, 'square', 'checkout-fixture-' || order_number, total, currency_code FROM commerce_orders;
        INSERT INTO commerce_suppliers (tenant_id, store_id, supplier_code, name, supplier_type, market_code)
        SELECT tenant_id, id, 'fixture', 'Supplier fixture', 'manufacturer', 'GB' FROM stores;
        INSERT INTO commerce_supplier_offers (tenant_id, supplier_id, tenant_catalogue_product_id, currency_code)
        SELECT c.tenant_id, s.id, c.id, 'GBP' FROM tenant_catalogue_products c JOIN commerce_suppliers s ON s.store_id = c.store_id;
        INSERT INTO commerce_inventory_locations (tenant_id, store_id, code, name, market_code)
        SELECT tenant_id, id, 'fixture', 'Stock fixture', 'GB' FROM stores;
        INSERT INTO commerce_inventory_levels (tenant_id, location_id, tenant_catalogue_product_id, on_hand)
        SELECT c.tenant_id, l.id, c.id, 3 FROM tenant_catalogue_products c JOIN commerce_inventory_locations l ON l.store_id = c.store_id
          WHERE l.code = 'fixture';`);
      const snapshot = await asApp<InventorySnapshot | null>(() => readHammyAdoptionInventory(tx, tenant));
      assert.ok(snapshot);
      assert.equal(snapshot.listingCount, seed.products.length);
      assert.deepEqual(snapshot.markets, ["GB"]);
      assert.equal(snapshot.testOrders, 1);
      assert.equal(snapshot.otherOrders, 0);
      assert.equal(snapshot.ordersWithPayment, 0);
      assert.equal(snapshot.paymentAttempts, 1);
      for (const product of seed.products) {
        const listing: InventorySnapshot["listings"][number] | undefined = snapshot.listings.find(row => row.productId === product.uuid);
        assert.ok(listing);
        assert.ok(listing.listingId);
        assert.equal(listing.sku, product.productId);
        assert.equal(Number(listing.ukPrice), product.priceGbp);
        assert.equal(listing.ukPublication, "published");
        assert.equal(listing.activeVariants, product.variants.length);
        assert.equal(listing.activeOffers, 1);
        assert.equal(listing.inventoryRecords, 1);
      }
      assert.doesNotMatch(JSON.stringify(snapshot), /Ola mug|test@example/);
      assert.equal(await asApp(() => readHammyAdoptionInventory(tx, otherTenant)), null);
    });

    await t.test("the application role still cannot write to stores directly, and the function only serves the current tenant", async () => {
      await asApp(async () => {
        await assert.rejects(db.query("INSERT INTO stores (tenant_id, name, slug) VALUES ($1, 'x', 'evil')", [tenant]), /permission denied for table stores/);
        await assert.rejects(db.query("UPDATE stores SET name = 'x' WHERE slug = 'main'"), /permission denied for table stores/);
        await assert.rejects(db.query("SELECT zayvi_hammy_setup.ensure_store($1::uuid)", [otherTenant]), /limited to the current tenant/);
        await assert.rejects(db.query("SELECT zayvi_hammy_setup.ensure_store(NULL)"), /limited to the current tenant/);
      });
    });

    await t.test("the provisioning role itself can see and create only Hammy's store", async () => {
      await db.exec(`SET ROLE zayvi_hammy_provisioner; SELECT set_config('app.tenant_id', '${tenant}', false);`);
      try {
        const visible = (await db.query<{ slug: string }>("SELECT slug FROM stores")).rows.map(r => r.slug);
        assert.deepEqual(visible, ["hammy"]);
        await assert.rejects(db.query("SELECT name FROM stores"), /permission denied/);
        await assert.rejects(db.query("INSERT INTO stores (tenant_id, name, slug, status, brand_name, default_market_code, storefront_market_codes, storefront_market_switcher) VALUES ($1, 'My Store - Hammy', 'other', 'active', 'Hammy Store', 'GB', ARRAY['GB'], false)", [tenant]), /row-level security|policy/i);
        await assert.rejects(db.query("INSERT INTO stores (tenant_id, name, slug, status, brand_name, default_market_code, storefront_market_codes, storefront_market_switcher) VALUES ($1, 'My Store - Hammy', 'hammy', 'active', 'Hammy Store', 'GB', ARRAY['GB','NG'], false)", [otherTenant]), /row-level security|policy/i);
        await assert.rejects(db.query("DELETE FROM stores"), /permission denied/);
      } finally { await db.exec("RESET ROLE"); }
    });

    await t.test("an unrelated role cannot call the function", async () => {
      await db.exec(`SET ROLE unrelated; SELECT set_config('app.tenant_id', '${tenant}', false);`);
      try { await assert.rejects(db.query("SELECT zayvi_hammy_setup.ensure_store($1::uuid)", [tenant]), /permission denied/); } finally { await db.exec("RESET ROLE"); }
    });
  } finally {
    await db.close();
  }
});
