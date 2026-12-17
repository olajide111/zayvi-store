import { randomUUID } from "node:crypto";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";
import {
  hammyEditableProducts, hammyMappedSkus, isHammyListingDetails,
  type HammyListingDetails, type HammyListingEdit, type HammyListingSave,
} from "./hammy-merchant-listing-edit";

export const hammyMerchantCataloguePath = "/platform/app/workspace/catalogue/hammy";
export const isHammyMerchantStore = (store: { slug: string }) => store.slug === "hammy";

const listingLimit = 100;
const listingStatuses = ["active", "paused", "archived"] as const;
const publicationStatuses = ["not_listed", "pending_review", "published", "held", "rejected", "withdrawn"] as const;

export type HammyMerchantListing = {
  id: string;
  name: string;
  sku: string | null;
  status: string;
  ukPrice: string | null;
  publication: string | null;
  activeVariants: number;
  details?: HammyListingDetails | null;
};

export type HammyMerchantCatalogue = { total: number; listings: HammyMerchantListing[] };

function isListing(value: unknown): value is HammyMerchantListing {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(row.id) &&
    typeof row.name === "string" && row.name.trim().length > 0 &&
    (row.sku === null || typeof row.sku === "string") &&
    listingStatuses.some(status => status === row.status) &&
    (row.ukPrice === null || (typeof row.ukPrice === "string" && /^\d+(?:\.\d+)?$/.test(row.ukPrice))) &&
    (row.publication === null || publicationStatuses.some(status => status === row.publication)) &&
    typeof row.activeVariants === "number" && Number.isSafeInteger(row.activeVariants) && row.activeVariants >= 0 &&
    (row.details === undefined || row.details === null || isHammyListingDetails(row.details));
}

export function parseHammyMerchantCatalogue(value: unknown): HammyMerchantCatalogue {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid Hammy catalogue.");
  const { total, listings } = value as Record<string, unknown>;
  if (typeof total !== "number" || !Number.isSafeInteger(total) || !Array.isArray(listings) ||
      total < listings.length || listings.length > listingLimit || !listings.every(isListing)) {
    throw new Error("Invalid Hammy catalogue.");
  }
  return { total, listings };
}

/** Read original Hammy catalogue rows through the authenticated merchant store transaction. */
export async function readHammyMerchantCatalogue(client: StoreDatabaseClient, context: StoreRequestContext) {
  const { rows } = await client.query(`
    WITH hammy AS (
      SELECT id, tenant_id FROM public.stores WHERE tenant_id = $1 AND id = $2 AND slug = 'hammy'
    ), catalogue AS (
      SELECT c.id, c.tenant_id, c.product_id, c.merchant_sku AS sku, c.status, p.name, p.slug,
        c.listing_overrides->'hammyPreview' AS edits
      FROM public.tenant_catalogue_products c
      JOIN hammy h ON h.tenant_id = c.tenant_id AND h.id = c.store_id
      JOIN public.catalogue_products p ON p.id = c.product_id
      WHERE c.status <> 'draft'
    )
    SELECT (SELECT count(*)::int FROM catalogue) AS total,
      COALESCE((SELECT jsonb_agg(to_jsonb(listing) ORDER BY listing.name, listing.id) FROM (
        SELECT c.id, c.name, c.sku, c.status,
          COALESCE((c.edits->>'pricePence')::numeric / 100, m.customer_price)::numeric(20,4)::text AS "ukPrice",
          m.publication_status AS publication,
          (SELECT count(*)::int FROM public.catalogue_product_variants v
            WHERE v.product_id = c.product_id AND v.status = 'active') AS "activeVariants",
          CASE WHEN c.product_id = ANY($4::uuid[]) AND m.id IS NOT NULL THEN jsonb_build_object(
            'productSlug', c.slug, 'revision', c.edits->>'revision', 'description', c.edits->>'description',
            'variants', COALESCE((SELECT jsonb_agg(jsonb_build_object(
              'sku', v.sku, 'colour', v.option_values->>'colour', 'size', v.option_values->>'size',
              'available', NOT COALESCE((c.edits->'disabledSkus') ? v.sku, false)
            ) ORDER BY v.option_values->>'colour', v.created_at, v.sku)
            FROM public.catalogue_product_variants v WHERE v.product_id = c.product_id AND v.status = 'active'
              AND v.sku ~ '^HAM-[A-Z0-9-]{3,30}$'
              AND jsonb_typeof(v.option_values->'colour') = 'string'
              AND jsonb_typeof(v.option_values->'size') = 'string'), '[]'::jsonb)) END AS details
        FROM catalogue c
        LEFT JOIN public.tenant_product_markets m
          ON m.tenant_id = c.tenant_id AND m.tenant_catalogue_product_id = c.id AND m.market_code = 'GB'
        ORDER BY c.name, c.id LIMIT $3
      ) listing), '[]'::jsonb) AS listings
    FROM hammy
  `, [context.tenantId, context.store.id, listingLimit, hammyEditableProducts]);
  if (rows.length !== 1) throw new Error("The signed-in store is not Hammy.");
  const catalogue = parseHammyMerchantCatalogue(rows[0]);
  for (const listing of catalogue.listings) {
    if (!listing.details) continue;
    const mappedSkus = hammyMappedSkus(listing.details.productSlug);
    listing.details.variants = listing.details.variants.filter(variant => mappedSkus.includes(variant.sku));
  }
  return catalogue;
}

/** Only the five mapped products can be edited. Store-local overrides leave canonical SKU and Printful rows intact. */
export async function saveHammyMerchantListing(
  client: StoreDatabaseClient, context: StoreRequestContext, edit: HammyListingEdit,
): Promise<HammyListingSave> {
  const { rows } = await client.query(`
    SELECT p.slug, c.listing_overrides #>> '{hammyPreview,revision}' AS revision,
      ARRAY(SELECT v.sku FROM public.catalogue_product_variants v
        WHERE v.product_id = c.product_id AND v.status = 'active'
          AND jsonb_typeof(v.option_values->'colour') = 'string'
          AND jsonb_typeof(v.option_values->'size') = 'string') AS skus
    FROM public.tenant_catalogue_products c
    JOIN public.stores s ON s.id = c.store_id AND s.tenant_id = c.tenant_id AND s.slug = 'hammy'
    JOIN public.catalogue_products p ON p.id = c.product_id
    JOIN public.tenant_product_markets m ON m.tenant_id = c.tenant_id
      AND m.tenant_catalogue_product_id = c.id AND m.market_code = 'GB' AND m.currency_code = 'GBP'
    WHERE c.tenant_id = $1 AND c.store_id = $2 AND c.id = $3
      AND c.status IN ('active', 'paused') AND c.product_id = ANY($4::uuid[])
    FOR UPDATE OF c
  `, [context.tenantId, context.store.id, edit.id, hammyEditableProducts]);
  const row = rows[0];
  if (rows.length !== 1 || !Array.isArray(row.skus) || typeof row.slug !== "string") return "unavailable";
  const existingSkus = row.skus;
  if (row.revision !== edit.revision) return "conflict";
  const mappedSkus = hammyMappedSkus(row.slug);
  if (edit.disabledSkus.some(sku => !mappedSkus.includes(sku) || !existingSkus.includes(sku))) return "unavailable";

  const edits = {
    revision: randomUUID(),
    description: edit.description,
    pricePence: edit.pricePence,
    disabledSkus: edit.disabledSkus,
  };
  const updated = await client.query(`
    UPDATE public.tenant_catalogue_products
    SET listing_overrides = listing_overrides || jsonb_build_object('hammyPreview', $4::jsonb), updated_at = now()
    WHERE tenant_id = $1 AND store_id = $2 AND id = $3
    RETURNING id
  `, [context.tenantId, context.store.id, edit.id, JSON.stringify(edits)]);
  return updated.rows.length === 1 ? "saved" : "unavailable";
}
