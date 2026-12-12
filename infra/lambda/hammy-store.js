"use strict";

/**
 * Provision Hammy as its own store with its own catalogue, for private test checkout.
 * Idempotent: running it twice changes nothing. It never touches Ola's "main" store or its products.
 * The catalogue seed comes from the trusted Next.js server (lib/hammy-store-catalogue.ts).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

function validateSeed(seed) {
  const products = Array.isArray(seed?.products) ? seed.products : null;
  if (!products || products.length < 1 || products.length > 20) throw fail("A Hammy catalogue of 1 to 20 products is required.");
  const seen = new Set();
  return products.map((p) => {
    const price = Number(p?.priceGbp);
    const text = (v, max) => typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null;
    const colours = Array.isArray(p?.colours) ? p.colours.map((c) => text(c, 40)) : [];
    const sizes = Array.isArray(p?.sizes) ? p.sizes.map((s) => text(s, 20)) : [];
    const variants = Array.isArray(p?.variants) ? p.variants : [];
    if (!UUID.test(String(p?.uuid)) || seen.has(p.uuid) || !/^hammy-print-[a-z0-9-]{1,60}$/.test(String(p?.productId)) ||
        !text(p?.name, 120) || !Number.isFinite(price) || price <= 0 || price > 1000 ||
        colours.length < 1 || colours.length > 10 || colours.includes(null) ||
        sizes.length < 1 || sizes.length > 10 || sizes.includes(null) ||
        variants.length < 1 || variants.length > 60 ||
        variants.some((v) => !/^HAM-[A-Z0-9-]{3,30}$/.test(String(v?.sku)) || !colours.includes(v?.colour) || !sizes.includes(v?.size))) {
      throw fail("The Hammy catalogue seed is not valid.");
    }
    seen.add(p.uuid);
    return { uuid: p.uuid, productId: p.productId, name: p.name.trim(), price, colours, sizes, variants, image: text(p.image, 200) };
  });
}

async function provisionHammyStore(tx, tenantId, seed) {
  const products = validateSeed(seed);

  const store = await tx.query(
    `INSERT INTO stores (tenant_id, name, slug, status, brand_name, default_market_code, storefront_market_codes, storefront_market_switcher)
     VALUES ($1, 'My Store - Hammy', 'hammy', 'active', 'Hammy Store', 'GB', ARRAY['GB'], false)
     ON CONFLICT (tenant_id, slug) DO UPDATE SET updated_at = now()
     RETURNING id`,
    [tenantId]
  );
  const storeId = store.rows[0].id;

  let created = 0;
  for (const p of products) {
    await tx.query(
      `INSERT INTO catalogue_products (id, canonical_code, slug, name, brand_name, product_type, lifecycle_status, attributes)
       VALUES ($1, $2, $3, $4, 'Hammy Store', 'apparel', 'active', $5::jsonb)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, attributes = EXCLUDED.attributes, updated_at = now()`,
      [p.uuid, p.productId.toUpperCase(), p.productId, p.name,
       JSON.stringify({ colors: p.colours.map((name) => ({ name })), sizes: p.sizes, image: p.image })]
    );

    const listing = await tx.query(
      `INSERT INTO tenant_catalogue_products (tenant_id, store_id, product_id, merchant_sku, status)
       VALUES ($1, $2, $3, $4, 'active')
       ON CONFLICT (tenant_id, product_id) DO UPDATE SET status = 'active', updated_at = now()
         WHERE tenant_catalogue_products.store_id = EXCLUDED.store_id
       RETURNING id, (xmax = 0) AS inserted`,
      [tenantId, storeId, p.uuid, p.productId]
    );
    if (listing.rowCount === 0) throw fail("A Hammy product already belongs to a different store.", 409);
    if (listing.rows[0].inserted) created += 1;

    await tx.query(
      `INSERT INTO tenant_product_markets
         (tenant_id, tenant_catalogue_product_id, market_code, availability_status, compliance_status, publication_status,
          requires_human_approval, customer_price, currency_code, price_observed_at)
       VALUES ($1, $2, 'GB', 'available', 'approved', 'published', false, $3::numeric, 'GBP', now())
       ON CONFLICT (tenant_id, tenant_catalogue_product_id, market_code)
       DO UPDATE SET customer_price = EXCLUDED.customer_price, availability_status = 'available', updated_at = now()`,
      [tenantId, listing.rows[0].id, p.price]
    );

    for (const v of p.variants) {
      await tx.query(
        `INSERT INTO catalogue_product_variants (product_id, variant_code, sku, option_values)
         VALUES ($1, $2, $2, $3::jsonb)
         ON CONFLICT (product_id, variant_code) DO UPDATE SET option_values = EXCLUDED.option_values`,
        [p.uuid, v.sku, JSON.stringify({ colour: v.colour, size: v.size })]
      );
    }
  }

  return { storeId, slug: "hammy", products: products.length, newlyListed: created, markets: ["GB"] };
}

module.exports = { provisionHammyStore, validateSeed };
