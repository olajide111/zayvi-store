import { createHash } from "node:crypto";
import { INITIAL_MARKETS } from "./commerce-intelligence";
import type { MerchantVariant } from "./merchant-variants";
import { parseMerchantFirstProduct, type MerchantFirstProduct, type MerchantSalesChannel, type MerchantSupplierSource } from "./merchant-first-product";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

export function firstProductSlug(storeId: string) {
  return "merchant-first-" + createHash("sha256").update(storeId).digest("hex");
}

export async function readFirstMerchantProduct(client: StoreDatabaseClient, context: StoreRequestContext) {
  const { rows } = await client.query(`
    SELECT cp.name, COALESCE(tcp.listing_overrides->>'description', cp.attributes->>'desc') AS description, tcp.listing_overrides->>'category' AS category, tcp.listing_overrides->>'industry' AS industry,
      tcp.listing_overrides->>'fulfilment' AS fulfilment, tcp.listing_overrides->'supplier' AS supplier, tcp.listing_overrides->>'videoUrl' AS "videoUrl", tcp.listing_overrides->>'brand' AS brand, tcp.listing_overrides->>'salesChannel' AS "salesChannel", tcp.listing_overrides->'variants' AS variants, tpm.market_code AS market,
      trim_scale(tpm.customer_price)::text AS price
    FROM public.tenant_catalogue_products tcp
    JOIN public.catalogue_products cp ON cp.id = tcp.product_id
    JOIN public.tenant_product_markets tpm
      ON tpm.tenant_id = tcp.tenant_id AND tpm.tenant_catalogue_product_id = tcp.id
      AND tpm.market_code = tcp.listing_overrides->>'firstMarket'
    WHERE tcp.tenant_id = $1 AND tcp.store_id = $2 AND cp.slug = $3 AND tcp.status <> 'archived'
  `, [context.tenantId, context.store.id, firstProductSlug(context.store.id)]);
  if (rows.length === 0) return null;
  const draft = parseMerchantFirstProduct(rows[0]);
  if (rows.length !== 1 || !draft) throw new Error("First product data is invalid.");
  return draft;
}

async function createMerchantProduct(
  client: StoreDatabaseClient, context: StoreRequestContext, product: MerchantFirstProduct, slug: string,
) {
  const { tenantId, store, membershipId } = context;
  const { rows } = await client.query(`
    INSERT INTO public.catalogue_products (slug, name, product_type, lifecycle_status, attributes)
    VALUES ($1, $2, $3, 'draft', $4::jsonb)
    ON CONFLICT (slug) DO NOTHING
    RETURNING id
  `, [slug, product.name, product.industry, JSON.stringify({ category: product.category ?? product.industry, desc: product.description })]);

  if (rows.length === 1) {
    const listing = await client.query(`
      INSERT INTO public.tenant_catalogue_products (tenant_id, store_id, product_id, status, listing_overrides, created_by)
      VALUES ($1, $2, $3, 'draft', $4::jsonb, $5) RETURNING id
    `, [tenantId, store.id, rows[0].id, JSON.stringify({
      industry: product.industry, category: product.category, fulfilment: product.fulfilment, firstMarket: product.market, supplier: product.supplier, videoUrl: product.videoUrl, brand: product.brand, salesChannel: product.salesChannel,
    }), membershipId]);
    if (listing.rows.length !== 1) throw new Error("First product listing is unavailable.");
    await client.query(`
      INSERT INTO public.tenant_product_markets (tenant_id, tenant_catalogue_product_id, market_code, customer_price, currency_code)
      VALUES ($1, $2, $3, $4, $5)
    `, [tenantId, listing.rows[0].id, product.market, product.price, INITIAL_MARKETS[product.market].currency]);
    return String(listing.rows[0].id);
  }

  const existing = await client.query(`
    SELECT tcp.id FROM public.tenant_catalogue_products tcp
    JOIN public.catalogue_products cp ON cp.id=tcp.product_id
    WHERE tcp.tenant_id=$1 AND tcp.store_id=$2 AND cp.slug=$3
  `, [tenantId, store.id, slug]);
  if (existing.rows.length !== 1 || typeof existing.rows[0].id !== "string") {
    throw new Error("Existing product listing is unavailable.");
  }
  return existing.rows[0].id;
}

export async function createFirstMerchantProduct(
  client: StoreDatabaseClient, context: StoreRequestContext, product: MerchantFirstProduct,
) {
  await createMerchantProduct(client, context, product, firstProductSlug(context.store.id));
  // Concurrent or lost-response retries return the original draft for this store.
  const saved = await readFirstMerchantProduct(client, context);
  if (!saved) throw new Error("First product is unavailable.");
  return saved;
}

export async function listMerchantDraftProducts(client: StoreDatabaseClient, context: StoreRequestContext) {
  const { rows } = await client.query(`
    SELECT tcp.id, (cp.slug = $3) AS is_first, cp.name, COALESCE(tcp.listing_overrides->>'description', cp.attributes->>'desc') AS description,
      tcp.listing_overrides->>'category' AS category, tcp.listing_overrides->>'industry' AS industry, tcp.listing_overrides->>'fulfilment' AS fulfilment, tcp.listing_overrides->'supplier' AS supplier, tcp.listing_overrides->>'videoUrl' AS "videoUrl", tcp.listing_overrides->>'brand' AS brand, tcp.listing_overrides->>'salesChannel' AS "salesChannel", tcp.listing_overrides->'variants' AS variants,
      tpm.market_code AS market, trim_scale(tpm.customer_price)::text AS price
    FROM public.tenant_catalogue_products tcp
    JOIN public.catalogue_products cp ON cp.id = tcp.product_id
    JOIN public.tenant_product_markets tpm ON tpm.tenant_id = tcp.tenant_id
      AND tpm.tenant_catalogue_product_id = tcp.id AND tpm.market_code = tcp.listing_overrides->>'firstMarket'
    WHERE tcp.tenant_id = $1 AND tcp.store_id = $2 AND tcp.status = 'draft'
      AND (cp.slug = $3 OR cp.slug LIKE 'merchant-draft-%')
    ORDER BY (cp.slug = $3) DESC, tcp.created_at DESC, tcp.id
    LIMIT 100
  `, [context.tenantId, context.store.id, firstProductSlug(context.store.id)]);
  return rows.map(row => {
    const product = parseMerchantFirstProduct(row);
    if (!product || typeof row.id !== "string") throw new Error("Invalid catalogue draft.");
    return { id: row.id, isFirst: row.is_first === true, ...product };
  });
}

export async function addMerchantDraftProduct(
  client: StoreDatabaseClient, context: StoreRequestContext, product: MerchantFirstProduct, requestId: string,
) {
  // The same submission always maps to the same store-scoped slug.
  const slug = "merchant-draft-" + createHash("sha256").update(context.store.id + ":" + requestId).digest("hex");
  await createMerchantProduct(client, context, product, slug);
  return true;
}

export function createSourcedDraftProduct(
  client: StoreDatabaseClient, context: StoreRequestContext, product: MerchantFirstProduct, requestId: string,
) {
  const hash = createHash("sha256").update(context.store.id + ":" + requestId).digest("hex");
  return createMerchantProduct(client, context, product, "merchant-draft-sourced-" + hash);
}

export async function editMerchantDraftDescription(
  client: StoreDatabaseClient, context: StoreRequestContext, id: string, description: string, category?: string, supplier?: MerchantSupplierSource, videoUrl?: string, brand?: string, salesChannel?: MerchantSalesChannel, variants?: MerchantVariant[],
) {
  const { rows } = await client.query(`
    UPDATE public.tenant_catalogue_products tcp
    SET listing_overrides = CASE
      WHEN $6::text IS NULL THEN tcp.listing_overrides
      WHEN $6::text = '' THEN tcp.listing_overrides - 'category'
      ELSE jsonb_set(tcp.listing_overrides, '{category}', to_jsonb($6::text))
    END || jsonb_build_object('description', $4::text)
      || CASE WHEN $7::jsonb IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('supplier', $7::jsonb) END
      || CASE WHEN $8::text IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('videoUrl', NULLIF($8::text, '')) END
      || CASE WHEN $9::text IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('brand', NULLIF($9::text, '')) END
      || CASE WHEN $10::text IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('salesChannel', $10::text) END
      || CASE WHEN $11::jsonb IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('variants', $11::jsonb) END,
      updated_at = now()
    FROM public.catalogue_products cp
    WHERE tcp.tenant_id = $1 AND tcp.store_id = $2 AND tcp.id = $3 AND tcp.status = 'draft'
      AND tcp.product_id = cp.id AND (cp.slug = $5 OR cp.slug LIKE 'merchant-draft-%')
    RETURNING tcp.id
  `, [context.tenantId, context.store.id, id, description, firstProductSlug(context.store.id), category ?? null, supplier ? JSON.stringify(supplier) : null, videoUrl ?? null, brand ?? null, salesChannel ?? null, variants ? JSON.stringify(variants) : null]);
  return rows.length === 1;
}
