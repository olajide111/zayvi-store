import { createHash } from "node:crypto";
import { INITIAL_MARKETS } from "./commerce-intelligence";
import { parseMerchantFirstProduct, type MerchantFirstProduct } from "./merchant-first-product";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

function firstProductSlug(storeId: string) {
  return "merchant-first-" + createHash("sha256").update(storeId).digest("hex");
}

const merchantProductQuery = `
    SELECT cp.name, cp.attributes->>'desc' AS description, tcp.listing_overrides->>'industry' AS industry,
      tcp.listing_overrides->>'fulfilment' AS fulfilment, tpm.market_code AS market,
      trim_scale(tpm.customer_price)::text AS price
    FROM public.tenant_catalogue_products tcp
    JOIN public.catalogue_products cp ON cp.id = tcp.product_id
    JOIN public.tenant_product_markets tpm
      ON tpm.tenant_id = tcp.tenant_id AND tpm.tenant_catalogue_product_id = tcp.id
      AND tpm.market_code = tcp.listing_overrides->>'firstMarket'
`;

export async function readFirstMerchantProduct(client: StoreDatabaseClient, context: StoreRequestContext) {
  const { rows } = await client.query(`
    ${merchantProductQuery}
    WHERE tcp.tenant_id = $1 AND tcp.store_id = $2 AND cp.slug = $3 AND tcp.status <> 'archived'
  `, [context.tenantId, context.store.id, firstProductSlug(context.store.id)]);
  if (rows.length === 0) return null;
  const draft = parseMerchantFirstProduct(rows[0]);
  if (rows.length !== 1 || !draft) throw new Error("First product data is invalid.");
  return draft;
}

export async function createFirstMerchantProduct(
  client: StoreDatabaseClient, context: StoreRequestContext, product: MerchantFirstProduct, draftKey?: string,
) {
  const { tenantId, store, membershipId } = context;
  const firstSlug = firstProductSlug(store.id);
  const slug = draftKey ? `${firstSlug}-${draftKey}` : firstSlug;
  const { rows } = await client.query(`
    INSERT INTO public.catalogue_products (slug, name, product_type, lifecycle_status, attributes)
    VALUES ($1, $2, $3, 'draft', $4::jsonb)
    ON CONFLICT (slug) DO NOTHING
    RETURNING id
  `, [slug, product.name, product.industry, JSON.stringify({ category: product.industry, desc: product.description })]);

  if (rows.length === 1) {
    const listing = await client.query(`
      INSERT INTO public.tenant_catalogue_products (tenant_id, store_id, product_id, status, listing_overrides, created_by)
      VALUES ($1, $2, $3, 'draft', $4::jsonb, $5) RETURNING id
    `, [tenantId, store.id, rows[0].id, JSON.stringify({
      industry: product.industry, fulfilment: product.fulfilment, firstMarket: product.market,
    }), membershipId]);
    if (listing.rows.length !== 1) throw new Error("First product listing is unavailable.");
    await client.query(`
      INSERT INTO public.tenant_product_markets (tenant_id, tenant_catalogue_product_id, market_code, customer_price, currency_code)
      VALUES ($1, $2, $3, $4, $5)
    `, [tenantId, listing.rows[0].id, product.market, product.price, INITIAL_MARKETS[product.market].currency]);
  }

  // Concurrent or lost-response retries return the original draft for this store.
  const { rows: savedRows } = await client.query(`
    ${merchantProductQuery}
    WHERE tcp.tenant_id = $1 AND tcp.store_id = $2 AND cp.slug = $3 AND tcp.status <> 'archived'
  `, [tenantId, store.id, slug]);
  const saved = savedRows.length === 1 ? parseMerchantFirstProduct(savedRows[0]) : null;
  if (!saved) throw new Error("First product is unavailable.");
  return saved;
}


export async function listMerchantProductDrafts(client: StoreDatabaseClient, context: StoreRequestContext) {
  const { rows } = await client.query(`
    ${merchantProductQuery}
    WHERE tcp.tenant_id = $1 AND tcp.store_id = $2 AND tcp.status <> 'archived'
      AND (cp.slug = $3 OR starts_with(cp.slug, $3 || '-'))
    ORDER BY tcp.created_at, tcp.id
  `, [context.tenantId, context.store.id, firstProductSlug(context.store.id)]);
  return rows.map(row => {
    const product = parseMerchantFirstProduct(row);
    if (!product) throw new Error("Product draft is invalid.");
    return product;
  });
}
