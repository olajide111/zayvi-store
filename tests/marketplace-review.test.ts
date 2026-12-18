import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  decideMarketplaceReview, listPublishedOlaListings, readMarketplaceSource, readSellerMarketplaceReviews, writeSellerMarketplaceReview,
} from "../lib/marketplace-review-db";
import { staffMarketplaceCommand } from "../lib/marketplace-review";
import { readOlaMarketplaceCheckoutListing } from "../lib/marketplace";
import type { StoreDatabaseClient } from "../lib/store-database";
import type { StoreRequestContext } from "../lib/store-access";

test("Marketplace gates publication on Ola opt-in, current approval and explicit Preview publication", async () => {
  const db = new PGlite();
  try {
    const ids = {
      tenant: "11111111-1111-1111-1111-111111111111", store: "22222222-2222-2222-2222-222222222222",
      member: "33333333-3333-3333-3333-333333333333", draft: "44444444-4444-4444-4444-444444444444",
      product: "55555555-5555-5555-5555-555555555555", other: "66666666-6666-6666-6666-666666666666",
    };
    const migration = (file: string) => readFileSync(`database/migrations/${file}.sql`, "utf8");
    await db.exec(migration("0001_multi_tenant_foundation").replace("CREATE EXTENSION IF NOT EXISTS pgcrypto;", ""));
    for (const file of ["0002_storefront_theme_versions", "0003_catalogue_market_foundation"]) await db.exec(migration(file));
    await db.exec(`CREATE ROLE zayvi_app; CREATE ROLE zayvi_sourcing_staff;
      GRANT SELECT,UPDATE ON stores,catalogue_products,tenant_catalogue_products,tenant_product_markets TO zayvi_app;
      INSERT INTO tenants(id,name,slug) VALUES ('${ids.tenant}','Ola','ola');
      INSERT INTO stores(id,tenant_id,name,slug) VALUES ('${ids.store}','${ids.tenant}','Ola','ola');
      INSERT INTO catalogue_products(id,slug,name,attributes) VALUES ('${ids.product}','merchant-draft-ola-test','Preview bag','{"desc":"Original bag description."}');
      INSERT INTO tenant_catalogue_products(id,tenant_id,store_id,product_id,listing_overrides)
        VALUES ('${ids.draft}','${ids.tenant}','${ids.store}','${ids.product}','{"firstMarket":"GB","category":"Bags","salesChannel":"storefront"}');
      INSERT INTO tenant_product_markets(tenant_id,tenant_catalogue_product_id,market_code,customer_price,currency_code)
        VALUES ('${ids.tenant}','${ids.draft}','GB',19.5,'GBP');`);
    await db.exec(migration("0040_ola_marketplace_review"));
    const client: StoreDatabaseClient = {
      async query(sql, args) { return { rows: (await db.query<Record<string, unknown>>(sql, args)).rows }; },
      release() {},
    };
    const scope = { tenantId: ids.tenant, storeId: ids.store };
    const seller = { tenantId: ids.tenant, store: { id: ids.store }, membershipId: ids.member } as StoreRequestContext;
    async function updateSource(sql: string) {
      await db.exec("RESET ROLE");
      await db.exec(sql);
      await db.exec("SET ROLE zayvi_app");
    }
    await db.exec(`SET ROLE zayvi_app; SELECT set_config('app.tenant_id','${ids.tenant}',false)`);
    assert.equal(await writeSellerMarketplaceReview(client, seller, { action: "submit", id: ids.draft, revision: null }), false);
    assert.equal(await writeSellerMarketplaceReview(client, seller, { action: "submit", id: ids.other, revision: null }), false);
    await updateSource(`UPDATE tenant_catalogue_products SET listing_overrides=listing_overrides || '{"salesChannel":"both"}'::jsonb`);
    await updateSource("UPDATE stores SET name='Hammy'");
    assert.equal(await writeSellerMarketplaceReview(client, seller, { action: "submit", id: ids.draft, revision: null }), false);
    await updateSource("UPDATE stores SET name='Ola'");
    assert.equal(await writeSellerMarketplaceReview(client, seller, { action: "submit", id: ids.draft, revision: null }), true);
    assert.equal(await writeSellerMarketplaceReview(client, seller, { action: "submit", id: ids.draft, revision: null }), false);
    const read = () => readMarketplaceSource(client, scope, ids.draft);
    const listings = (market: "GB" | "NG") => listPublishedOlaListings(client, read, market);
    const checkoutListing = () => readOlaMarketplaceCheckoutListing({
      readStore: async () => ({ name: "Ola" }),
      marketplace: { listings },
    }, "seller", "GB", ids.draft);
    const status = async () => (await readSellerMarketplaceReviews(client, seller))[0];
    const decide = async (action: "approve" | "publish" | "reject", note = "") =>
      decideMarketplaceReview(client, read, ids.member, { action, id: ids.draft, revision: (await status()).revision, note });
    assert.deepEqual(await listings("GB"), []);
    assert.equal(await decide("publish"), false);
    assert.equal(await decide("reject", "Check the measurements"), true);
    assert.equal((await status()).note, "Check the measurements");
    assert.equal(await writeSellerMarketplaceReview(client, seller,
      { action: "submit", id: ids.draft, revision: (await status()).revision }), true);
    const submitted = await status();
    assert.equal(await decide("approve"), true);
    assert.equal(await decideMarketplaceReview(client, read, ids.member, {
      action: "publish", id: ids.draft, revision: submitted.revision, note: "",
    }), false);
    assert.deepEqual(await listings("GB"), []);
    assert.equal(await checkoutListing(), null);
    assert.equal(await decide("publish"), true);
    assert.deepEqual(await listings("GB"), [{
      id: ids.draft, name: "Preview bag", category: "Bags", description: "Original bag description.", price: "19.5", market: "GB",
    }]);
    assert.deepEqual(await listings("NG"), []);
    assert.equal((await checkoutListing())?.price, "19.5");
    await updateSource(`UPDATE tenant_catalogue_products SET listing_overrides=listing_overrides || '{"description":"Changed details."}'::jsonb`);
    assert.deepEqual(await listings("GB"), []);
    assert.equal(await writeSellerMarketplaceReview(client, seller,
      { action: "withdraw", id: ids.draft, revision: (await status()).revision }), true);
    assert.equal((await status()).state, "withdrawn");
    assert.equal(await checkoutListing(), null);
    await db.exec("RESET ROLE");
    assert.deepEqual((await db.query("SELECT status FROM tenant_catalogue_products")).rows, [{ status: "draft" }]);
    assert.equal((await db.query("SELECT state FROM marketplace_listing_review_events")).rows.length, 6);
    assert.equal(staffMarketplaceCommand({ action: "reject", id: ids.draft, revision: submitted.revision, note: "" }), null);
  } finally {
    await db.close();
  }
});
