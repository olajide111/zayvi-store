"use strict";

const listingLimit = 100;

/** Inspect the existing store and its dependencies without provisioning anything. */
async function readHammyAdoptionInventory(tx, tenantId) {
  const { rows } = await tx.query(`
    WITH hammy AS (
      SELECT id, tenant_id, status, default_market_code, storefront_market_codes,
        theme_config <> '{}'::jsonb AS has_theme_settings
      FROM stores WHERE tenant_id = $1 AND slug = 'hammy'
    ), catalogue AS (
      SELECT c.id, c.tenant_id, c.product_id, c.merchant_sku, c.status, p.name
      FROM tenant_catalogue_products c
      JOIN hammy h ON (c.tenant_id, c.store_id) = (h.tenant_id, h.id)
      JOIN catalogue_products p ON p.id = c.product_id
    ), hammy_orders AS (
      SELECT o.id, o.tenant_id, o.source, o.payment_status
      FROM commerce_orders o JOIN hammy h ON (o.tenant_id, o.store_id) = (h.tenant_id, h.id)
    )
    SELECT h.id AS "storeId", h.status, btrim(h.default_market_code) AS "defaultMarket",
      h.storefront_market_codes AS markets, h.has_theme_settings AS "hasThemeSettings",
      (SELECT count(*)::int FROM commerce_storefront_content c
        WHERE (c.tenant_id, c.store_id) = (h.tenant_id, h.id)) AS "contentRecords",
      (SELECT count(*)::int FROM catalogue) AS "listingCount",
      (SELECT count(*)::int FROM hammy_orders WHERE source = 'preview') AS "testOrders",
      (SELECT count(*)::int FROM hammy_orders WHERE source <> 'preview') AS "otherOrders",
      (SELECT count(*)::int FROM hammy_orders WHERE payment_status IN ('paid', 'partially_refunded', 'refunded')) AS "ordersWithPayment",
      (SELECT count(*)::int FROM commerce_payment_attempts a
        JOIN hammy_orders o ON (a.tenant_id, a.order_id) = (o.tenant_id, o.id)) AS "paymentAttempts",
      COALESCE((SELECT jsonb_agg(to_jsonb(detail) ORDER BY detail.name, detail."listingId") FROM (
        SELECT c.id AS "listingId", c.product_id AS "productId", c.name,
          c.merchant_sku AS sku, c.status,
          m.customer_price::text AS "ukPrice", m.publication_status AS "ukPublication",
          (SELECT count(*)::int FROM catalogue_product_variants v
            WHERE v.product_id = c.product_id AND v.status = 'active') AS "activeVariants",
          (SELECT count(*)::int FROM commerce_inventory_levels i
            WHERE (i.tenant_id, i.tenant_catalogue_product_id) = (c.tenant_id, c.id)) AS "inventoryRecords",
          (SELECT count(*)::int FROM commerce_supplier_offers f
            WHERE (f.tenant_id, f.tenant_catalogue_product_id) = (c.tenant_id, c.id)
              AND f.status = 'active') AS "activeOffers"
        FROM catalogue c
        LEFT JOIN tenant_product_markets m
          ON (m.tenant_id, m.tenant_catalogue_product_id) = (c.tenant_id, c.id) AND m.market_code = 'GB'
        ORDER BY c.name, c.id LIMIT $2
      ) detail), '[]'::jsonb) AS listings
    FROM hammy h
  `, [tenantId, listingLimit]);
  return rows[0] ?? null;
}

module.exports = { readHammyAdoptionInventory };
