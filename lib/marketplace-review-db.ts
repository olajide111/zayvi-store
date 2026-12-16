import { randomUUID } from "node:crypto";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";
import {
  isOlaMarketplaceStore, type ListingSnapshot, type Marketplace, type MarketplaceReview,
  type PublishedOlaListing, type ReviewState, type SellerMarketplaceCommand, type StaffMarketplaceCommand,
} from "./marketplace-review";

type Scope = { tenantId: string; storeId: string };
type ReviewRow = { tenant_id: string; store_id: string; draft_id: string; revision: string;
  state: ReviewState; snapshot: ListingSnapshot; note: string | null };
type SourceReader = (scope: Scope, id: string) => Promise<ListingSnapshot | null>;

export async function readMarketplaceSource(client: StoreDatabaseClient, { tenantId, storeId }: Scope, id: string, lock = false): Promise<ListingSnapshot | null> {
  const { rows } = await client.query(`
    SELECT s.name AS seller, cp.name, COALESCE(tcp.listing_overrides->>'description', cp.attributes->>'desc') AS description,
      COALESCE(NULLIF(tcp.listing_overrides->>'category', ''), tcp.listing_overrides->>'industry') AS category,
      trim_scale(tpm.customer_price)::text AS price, tpm.market_code AS market,
      tcp.listing_overrides->>'salesChannel' AS channel
    FROM public.tenant_catalogue_products tcp JOIN public.stores s ON s.tenant_id=tcp.tenant_id AND s.id=tcp.store_id
    JOIN public.catalogue_products cp ON cp.id=tcp.product_id
    JOIN public.tenant_product_markets tpm ON tpm.tenant_id=tcp.tenant_id AND tpm.tenant_catalogue_product_id=tcp.id
      AND tpm.market_code=tcp.listing_overrides->>'firstMarket'
    WHERE tcp.tenant_id=$1 AND tcp.store_id=$2 AND tcp.id=$3 AND tcp.status='draft'
      AND s.status IN ('draft','active') AND (cp.slug LIKE 'merchant-draft-%' OR cp.slug LIKE 'merchant-first-%')
    ${lock ? "FOR SHARE OF tcp, cp, tpm, s" : ""}
  `, [tenantId, storeId, id]);
  const row = rows[0];
  if (rows.length !== 1 || !isOlaMarketplaceStore(row.seller) ||
      (row.market !== "GB" && row.market !== "NG") || (row.channel !== "marketplace" && row.channel !== "both") ||
      typeof row.name !== "string" || !row.name.trim() || typeof row.description !== "string" || !row.description.trim() ||
      typeof row.category !== "string" || !row.category.trim() || typeof row.price !== "string" ||
      !Number.isFinite(Number(row.price)) || Number(row.price) <= 0) return null;
  return { name: row.name, description: row.description, category: row.category, price: row.price, market: row.market, channel: row.channel };
}

function matches(snapshot: ListingSnapshot, source: ListingSnapshot | null) {
  return source !== null && source.name === snapshot.name && source.description === snapshot.description &&
    source.category === snapshot.category && source.price === snapshot.price &&
    source.market === snapshot.market && source.channel === snapshot.channel;
}

async function view(row: ReviewRow, read: SourceReader): Promise<MarketplaceReview> {
  const current = matches(row.snapshot, await read({ tenantId: row.tenant_id, storeId: row.store_id }, row.draft_id));
  return { draftId: row.draft_id, revision: row.revision, state: row.state, note: row.note, snapshot: row.snapshot, current };
}

async function recordEvent(client: StoreDatabaseClient, tenantId: string, draftId: string, revision: string, state: ReviewState, actor: string) {
  await client.query(`INSERT INTO public.marketplace_listing_review_events
    (tenant_id,draft_id,revision,state,actor) VALUES ($1,$2,$3,$4,$5)`, [tenantId, draftId, revision, state, actor]);
}

export async function readSellerMarketplaceReviews(client: StoreDatabaseClient, context: StoreRequestContext) {
  const scope = { tenantId: context.tenantId, storeId: context.store.id };
  const { rows } = await client.query(`SELECT * FROM public.marketplace_listing_reviews
    WHERE tenant_id=$1 AND store_id=$2 ORDER BY updated_at DESC LIMIT 100`, [scope.tenantId, scope.storeId]);
  return Promise.all((rows as ReviewRow[]).map(row => view(row, (_, id) => readMarketplaceSource(client, scope, id))));
}

export async function writeSellerMarketplaceReview(client: StoreDatabaseClient, context: StoreRequestContext, command: SellerMarketplaceCommand) {
  const scope = { tenantId: context.tenantId, storeId: context.store.id };
  const revision = randomUUID();
  const previous = await client.query(`SELECT * FROM public.marketplace_listing_reviews
    WHERE tenant_id=$1 AND store_id=$2 AND draft_id=$3 FOR UPDATE`, [scope.tenantId, scope.storeId, command.id]);
  const current = previous.rows[0] as ReviewRow | undefined;
  if ((current?.revision ?? null) !== command.revision) return false;

  if (command.action === "withdraw") {
    if (!current || !["submitted", "approved", "published"].includes(current.state)) return false;
    await client.query(`UPDATE public.marketplace_listing_reviews SET state='withdrawn', revision=$4, note=NULL, updated_at=now()
      WHERE tenant_id=$1 AND store_id=$2 AND draft_id=$3`, [scope.tenantId, scope.storeId, command.id, revision]);
    await recordEvent(client, scope.tenantId, command.id, revision, "withdrawn", context.membershipId);
    return true;
  }

  const snapshot = await readMarketplaceSource(client, scope, command.id, true);
  if (!snapshot || (current && ["submitted", "approved", "published"].includes(current.state) && matches(current.snapshot, snapshot))) return false;
  const result = current
    ? await client.query(`UPDATE public.marketplace_listing_reviews
        SET state='submitted', revision=$5, market=$6, snapshot=$7::jsonb, note=NULL, updated_at=now()
        WHERE tenant_id=$1 AND store_id=$2 AND draft_id=$3 AND revision=$4 RETURNING draft_id`,
      [scope.tenantId, scope.storeId, command.id, command.revision, revision, snapshot.market, JSON.stringify(snapshot)])
    : await client.query(`INSERT INTO public.marketplace_listing_reviews
        (tenant_id,store_id,draft_id,market,state,revision,snapshot) VALUES ($1,$2,$3,$4,'submitted',$5,$6::jsonb)
        ON CONFLICT DO NOTHING RETURNING draft_id`,
      [scope.tenantId, scope.storeId, command.id, snapshot.market, revision, JSON.stringify(snapshot)]);
  if (!result.rows.length) return false;
  await recordEvent(client, scope.tenantId, command.id, revision, "submitted", context.membershipId);
  return true;
}

export async function listStaffMarketplaceReviews(client: StoreDatabaseClient, read: SourceReader) {
  const { rows } = await client.query(`SELECT * FROM public.marketplace_listing_reviews
    ORDER BY CASE WHEN state IN ('submitted','approved') THEN 0 ELSE 1 END, updated_at DESC LIMIT 15`);
  // Follow tenant boundaries and avoid running more database queries than the pool can serve.
  const reviews = [];
  for (const row of rows as ReviewRow[]) reviews.push(await view(row, read));
  return reviews;
}

const transitions = {
  approve: { from: ["submitted"], to: "approved" },
  reject: { from: ["submitted"], to: "rejected" },
  publish: { from: ["approved"], to: "published" },
  withdraw: { from: ["submitted", "approved", "published"], to: "withdrawn" },
} as const satisfies Record<string, { from: readonly ReviewState[]; to: ReviewState }>;

export async function decideMarketplaceReview(client: StoreDatabaseClient, read: SourceReader, actor: string, command: Exclude<StaffMarketplaceCommand, { action: "list" }>) {
  const { rows } = await client.query(`SELECT * FROM public.marketplace_listing_reviews WHERE draft_id=$1 AND revision=$2 FOR UPDATE`, [command.id, command.revision]);
  if (rows.length !== 1) return false;
  const row = rows[0] as ReviewRow;
  const transition = transitions[command.action];
  if (!(transition.from as readonly ReviewState[]).includes(row.state)) return false;
  if ((command.action === "approve" || command.action === "publish") &&
      !matches(row.snapshot, await read({ tenantId: row.tenant_id, storeId: row.store_id }, row.draft_id))) return false;
  const revision = randomUUID();
  await client.query(`UPDATE public.marketplace_listing_reviews SET state=$3, revision=$4, note=$5, updated_at=now()
    WHERE tenant_id=$1 AND draft_id=$2`, [row.tenant_id, row.draft_id, transition.to, revision, command.note || null]);
  await recordEvent(client, row.tenant_id, row.draft_id, revision, transition.to, actor);
  return true;
}

export async function listPublishedOlaListings(client: StoreDatabaseClient, read: SourceReader, market: Marketplace) {
  const { rows } = await client.query(`SELECT * FROM public.marketplace_listing_reviews
    WHERE state='published' AND market=$1 ORDER BY updated_at DESC LIMIT 15`, [market]);
  const listings: PublishedOlaListing[] = [];
  for (const row of rows as ReviewRow[]) {
    if (matches(row.snapshot, await read({ tenantId: row.tenant_id, storeId: row.store_id }, row.draft_id))) {
      const { name, description, category, price, market: code } = row.snapshot;
      listings.push({ id: row.draft_id, name, description, category, price, market: code });
    }
  }
  return listings;
}
