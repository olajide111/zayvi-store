import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { isUsStorefrontCatalogueRequest, readUsStorefrontCatalogue } from "../infra/lambda/us-storefront-catalogue";

test("the US browse endpoint accepts only a direct Preview GET", () => {
  const request = { requestContext: { http: { method: "GET" } } };
  assert.equal(isUsStorefrontCatalogueRequest(request, "zayvi-preview-api"), true);
  assert.equal(isUsStorefrontCatalogueRequest(request, "zayvi-production-api"), false);
  assert.equal(isUsStorefrontCatalogueRequest({ requestContext: { ...request.requestContext, apiId: "gateway" } }, "zayvi-preview-api"), false);
  assert.equal(isUsStorefrontCatalogueRequest({ requestContext: { http: { method: "POST" } } }, "zayvi-preview-api"), false);
  assert.equal(isUsStorefrontCatalogueRequest({}, "zayvi-preview-api"), false);
});

test("US reference market stays disabled and the catalogue shows only approved USD offers for the house store", async () => {
  const db = new PGlite();
  const migration = (file: string) => readFileSync(`database/migrations/${file}.sql`, "utf8");
  try {
    await db.exec(migration("0001_multi_tenant_foundation").replace("CREATE EXTENSION IF NOT EXISTS pgcrypto;", ""));
    await db.exec(migration("0002_storefront_theme_versions"));
    await db.exec(migration("0003_catalogue_market_foundation"));
    await db.exec(migration("0042_us_storefront_market"));
    await db.exec(migration("0042_us_storefront_market"));
    assert.deepEqual((await db.query("SELECT code, currency_code, enabled FROM commerce_markets ORDER BY code")).rows, [
      { code: "GB", currency_code: "GBP", enabled: false },
      { code: "NG", currency_code: "NGN", enabled: false },
      { code: "US", currency_code: "USD", enabled: false },
    ]);
    await db.exec(`
      INSERT INTO tenants(name, slug, status)
      VALUES ('Zayvi', 'zayvi', 'active'), ('Independent seller', 'seller', 'active');
      INSERT INTO stores(tenant_id, name, slug, status)
      SELECT id, name, 'main', 'active' FROM tenants;
      INSERT INTO stores(tenant_id, name, slug, status)
      SELECT id, 'Hammy', 'hammy', 'active' FROM tenants WHERE slug = 'zayvi';

      INSERT INTO catalogue_products(slug, name, lifecycle_status)
      SELECT code, code, CASE WHEN code = 'retired' THEN 'retired' ELSE 'active' END
      FROM unnest(ARRAY['approved-usd', 'uk-only', 'ng-only', 'hammy', 'foreign-store', 'draft', 'held',
                        'unavailable', 'unapproved', 'no-price', 'fractional-cent', 'retired']) AS codes(code);
      INSERT INTO tenant_catalogue_products(tenant_id, store_id, product_id, status)
      SELECT s.tenant_id, s.id, cp.id, CASE WHEN cp.slug = 'draft' THEN 'draft' ELSE 'active' END
      FROM catalogue_products cp
      JOIN stores s ON s.slug = CASE WHEN cp.slug = 'hammy' THEN 'hammy' ELSE 'main' END
      JOIN tenants t ON t.id = s.tenant_id AND t.slug = CASE WHEN cp.slug = 'foreign-store' THEN 'seller' ELSE 'zayvi' END;

      INSERT INTO tenant_product_markets
        (tenant_id, tenant_catalogue_product_id, market_code, currency_code, availability_status,
         compliance_status, publication_status, customer_price)
      SELECT tcp.tenant_id, tcp.id,
        CASE cp.slug WHEN 'uk-only' THEN 'GB' WHEN 'ng-only' THEN 'NG' ELSE 'US' END,
        CASE cp.slug WHEN 'uk-only' THEN 'GBP' WHEN 'ng-only' THEN 'NGN' ELSE 'USD' END,
        CASE WHEN cp.slug = 'unavailable' THEN 'out_of_stock' ELSE 'available' END,
        CASE WHEN cp.slug = 'unapproved' THEN 'pending' ELSE 'approved' END,
        CASE WHEN cp.slug = 'held' THEN 'held' ELSE 'published' END,
        CASE cp.slug WHEN 'no-price' THEN NULL WHEN 'fractional-cent' THEN 12.505 ELSE 12.50 END
      FROM tenant_catalogue_products tcp JOIN catalogue_products cp ON cp.id = tcp.product_id;
    `);
    const { rows: [tenant] } = await db.query<{ id: string }>("SELECT id FROM tenants WHERE slug = 'zayvi'");
    const offers: { slug: string; market_code: string; currency_code: string; customer_price: string }[] =
      await readUsStorefrontCatalogue(db, tenant.id);
    assert.deepEqual(offers.map(offer => [offer.slug, offer.market_code, offer.currency_code, Number(offer.customer_price)]), [
      ["approved-usd", "US", "USD", 12.5],
    ]);
  } finally {
    await db.close();
  }
});
