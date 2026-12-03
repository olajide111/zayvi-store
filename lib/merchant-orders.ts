import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

export type MerchantOrderSummary = {
  orderNumber: string;
  market: string;
  currency: string;
  total: string;
  orderStatus: string;
  paymentStatus: string;
  fulfilmentStatus: string;
  createdAt: string;
  preview: boolean;
  openReturns: number;
};

export function parseMerchantOrders(value: unknown): MerchantOrderSummary[] | null {
  if (!Array.isArray(value) || value.length > 50) return null;
  const result: MerchantOrderSummary[] = [];
  for (const order of value) {
    if (!order || typeof order !== "object" ||
      typeof order.orderNumber !== "string" || !/^[A-Za-z0-9_.:-]{1,64}$/.test(order.orderNumber) ||
      typeof order.market !== "string" || !/^[A-Z]{2}$/.test(order.market) ||
      typeof order.currency !== "string" || !/^[A-Z]{3}$/.test(order.currency) ||
      typeof order.total !== "string" || !/^\d{1,16}(?:\.\d{1,4})?$/.test(order.total) ||
      typeof order.createdAt !== "string" || !Number.isFinite(Date.parse(order.createdAt)) ||
      typeof order.preview !== "boolean" || !Number.isSafeInteger(order.openReturns) || order.openReturns < 0 ||
      !["draft", "pending_payment", "confirmed", "cancelled", "completed"].includes(order.orderStatus) ||
      !["unpaid", "pending", "paid", "failed", "partially_refunded", "refunded"].includes(order.paymentStatus) ||
      !["unfulfilled", "processing", "fulfilled", "cancelled"].includes(order.fulfilmentStatus)) return null;

    const { orderNumber, market, currency, total, orderStatus, paymentStatus, fulfilmentStatus, createdAt, preview, openReturns } = order;
    result.push({ orderNumber, market, currency, total, orderStatus, paymentStatus, fulfilmentStatus, createdAt, preview, openReturns });
  }
  return result;
}

export async function listMerchantOrders(client: StoreDatabaseClient, context: StoreRequestContext) {
  const { rows } = await client.query(`
    SELECT o.order_number AS "orderNumber", o.market_code AS market, o.currency_code AS currency,
      o.total::text AS total, o.order_status AS "orderStatus", o.payment_status AS "paymentStatus",
      o.fulfilment_status AS "fulfilmentStatus", to_char(o.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "createdAt",
      (o.source = 'preview') AS preview,
      (SELECT count(*)::int FROM public.commerce_returns r
       WHERE r.tenant_id = o.tenant_id AND r.order_id = o.id
         AND r.status IN ('requested', 'approved', 'received')) AS "openReturns"
    FROM public.commerce_orders o
    WHERE o.tenant_id = $1::uuid AND o.store_id = $2::uuid
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT 50
  `, [context.tenantId, context.store.id]);
  const orders = parseMerchantOrders(rows);
  if (!orders) throw new Error("Stored order summary is invalid.");
  return orders;
}
