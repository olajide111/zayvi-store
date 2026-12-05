import { createSourcedDraftProduct } from "./merchant-first-product-db";
import { sourcingPage, sourcingPageSize, type SellerSourceCommand, type SourceRequest, type StaffSourceCommand } from "./merchant-sourcing";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

const fields = `id, product, details, market, budget_minor::float8 AS "budgetMinor",
  status, offer, review_note AS "reviewNote", draft_id AS "draftId"`;

export async function readSellerSourcing(client: StoreDatabaseClient, context: StoreRequestContext, page: unknown) {
  const { rows } = await client.query(`
    SELECT ${fields} FROM public.merchant_sourcing_requests
    WHERE tenant_id=$1 AND store_id=$2
    ORDER BY created_at DESC, id DESC LIMIT $3 OFFSET $4
  `, [context.tenantId, context.store.id, sourcingPageSize, (sourcingPage(page) - 1) * sourcingPageSize]);
  return rows as SourceRequest[];
}

export async function writeSellerSourcing(
  client: StoreDatabaseClient, context: StoreRequestContext, command: SellerSourceCommand,
) {
  const scope = [context.tenantId, context.store.id, command.id];
  const actor = context.membershipId;
  if (command.action === "request") {
    await client.query(`
      INSERT INTO public.merchant_sourcing_requests
        (tenant_id, store_id, store_name, id, requested_by, product, details, market, budget_minor)
      SELECT tenant_id, id, name, $3, $4, $5, $6, $7, $8 FROM public.stores WHERE tenant_id=$1 AND id=$2
      ON CONFLICT (id) DO NOTHING
    `, [...scope, actor, command.product, command.details, command.market, command.budgetMinor]);
    const saved = await client.query(`
      SELECT id FROM public.merchant_sourcing_requests WHERE tenant_id=$1 AND store_id=$2 AND id=$3
    `, scope);
    return saved.rows.length === 1;
  }

  const { rows } = await client.query(`
    SELECT ${fields} FROM public.merchant_sourcing_requests
    WHERE tenant_id=$1 AND store_id=$2 AND id=$3 FOR UPDATE
  `, scope);
  const request = rows[0] as SourceRequest | undefined;
  if (!request) return false;
  const target = command.action === "accept" ? "accepted" : "closed";
  if (request.status === target) return true;
  let draftId: string | null = null;
  if (command.action === "accept") {
    if (request.status !== "offered" || !request.offer) return false;
    const { name, category } = request.offer;
    draftId = await createSourcedDraftProduct(client, context, {
      name, industry: "General retail", category, market: request.market,
      price: command.price, fulfilment: "supplier_fulfilled", description: "",
    }, command.id);
  } else if (request.status !== "requested" && request.status !== "offered") {
    return false;
  }
  await client.query(`
    UPDATE public.merchant_sourcing_requests SET status=$4, resolved_by=$5, resolved_at=now(), draft_id=$6
    WHERE tenant_id=$1 AND store_id=$2 AND id=$3
  `, [...scope, target, actor, draftId]);
  return true;
}

export async function runStaffSourcing(client: StoreDatabaseClient, actor: string, command: StaffSourceCommand) {
  if (command.action === "list") {
    const { rows } = await client.query(`
      SELECT ${fields}, store_name AS "storeName", reviewed_by AS "reviewedBy", reviewed_at AS "reviewedAt"
      FROM public.merchant_sourcing_requests
      ORDER BY (status='requested') DESC, created_at DESC, id DESC LIMIT $1 OFFSET $2
    `, [sourcingPageSize, (sourcingPage(command.page) - 1) * sourcingPageSize]);
    return rows;
  }
  if (command.action === "read") {
    const { rows } = await client.query(`
      SELECT ${fields} FROM public.merchant_sourcing_requests WHERE id=$1
    `, [command.id]);
    return rows[0] ?? null;
  }
  const offer = command.action === "offer" ? command.offer : null;
  const { rows } = await client.query(`
    UPDATE public.merchant_sourcing_requests
    SET status=$2, offer=$3::jsonb, review_note=$4, reviewed_by=$5, reviewed_at=now()
    WHERE id=$1 AND status='requested' AND ($6::bigint IS NULL OR $6 <= budget_minor)
    RETURNING id
  `, [command.id, offer ? "offered" : "declined", offer ? JSON.stringify(offer) : null,
    command.action === "decline" ? command.note : null, actor, offer?.landedMinor ?? null]);
  return rows.length === 1;
}
