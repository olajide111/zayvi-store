import type { PreviewStockHold } from "./merchant-preview-stock";
import { parsePreviewStockReleaseHistory, previewStockReleaseHistoryLimit, type PreviewStockReleaseReason } from "./merchant-preview-stock-history";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

export async function recordExpiredPreviewStockRelease(client: StoreDatabaseClient, scope: { tenantId: string; storeId: string },
  hold: PreviewStockHold, reason: PreviewStockReleaseReason, membershipId?: string) {
  await client.query(`
    INSERT INTO public.commerce_operations_audit_events
      (tenant_id, actor_type, actor_reference, action, entity_type, entity_id, market_code, summary, metadata)
    VALUES ($1, CASE WHEN $2::text IS NULL THEN 'system' ELSE 'admin' END, $2, 'preview_stock_hold_released',
      'tenant_catalogue_product', $3, $4, 'Released expired test checkout hold',
      jsonb_build_object('storeId', $5::text, 'sku', $6::text, 'provider', $7::text, 'reason', $8::text, 'checkoutReference', $9::text))
  `, [scope.tenantId, membershipId ?? null, hold.productId, hold.market, scope.storeId, hold.sku,
    hold.market === "GB" ? "square" : "kredal", reason, hold.reference]);
}

export async function readPreviewStockReleaseHistory(client: StoreDatabaseClient, context: StoreRequestContext, productId: string) {
  const { rows } = await client.query(`
    SELECT event.id, event.metadata->>'sku' AS sku, event.metadata->>'provider' AS provider,
      event.metadata->>'reason' AS reason,
      to_char(event.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "recordedAt"
    FROM public.commerce_operations_audit_events event
    JOIN public.tenant_catalogue_products listing ON listing.tenant_id = event.tenant_id AND listing.id = event.entity_id
    WHERE event.tenant_id = $1 AND listing.store_id = $2::uuid AND event.metadata->>'storeId' = $2::uuid::text
      AND event.entity_id = $3 AND event.entity_type = 'tenant_catalogue_product' AND event.action = 'preview_stock_hold_released'
    ORDER BY event.created_at DESC, event.id DESC
    LIMIT $4
  `, [context.tenantId, context.store.id, productId, previewStockReleaseHistoryLimit]);
  const history = parsePreviewStockReleaseHistory(rows);
  if (!history) throw new Error("Stored test hold releases are invalid.");
  return history;
}
