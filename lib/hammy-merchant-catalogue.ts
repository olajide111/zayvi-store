import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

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
    typeof row.activeVariants === "number" && Number.isSafeInteger(row.activeVariants) && row.activeVariants >= 0;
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
      SELECT c.id, c.tenant_id, c.product_id, c.merchant_sku AS sku, c.status, p.name
      FROM public.tenant_catalogue_products c
      JOIN hammy h ON h.tenant_id = c.tenant_id AND h.id = c.store_id
      JOIN public.catalogue_products p ON p.id = c.product_id
      WHERE c.status <> 'draft'
    )
    SELECT (SELECT count(*)::int FROM catalogue) AS total,
      COALESCE((SELECT jsonb_agg(to_jsonb(listing) ORDER BY listing.name, listing.id) FROM (
        SELECT c.id, c.name, c.sku, c.status, m.customer_price::text AS "ukPrice", m.publication_status AS publication,
          (SELECT count(*)::int FROM public.catalogue_product_variants v
            WHERE v.product_id = c.product_id AND v.status = 'active') AS "activeVariants"
        FROM catalogue c
        LEFT JOIN public.tenant_product_markets m
          ON m.tenant_id = c.tenant_id AND m.tenant_catalogue_product_id = c.id AND m.market_code = 'GB'
        ORDER BY c.name, c.id LIMIT $3
      ) listing), '[]'::jsonb) AS listings
    FROM hammy
  `, [context.tenantId, context.store.id, listingLimit]);
  if (rows.length !== 1) throw new Error("The signed-in store is not Hammy.");
  return parseHammyMerchantCatalogue(rows[0]);
}
