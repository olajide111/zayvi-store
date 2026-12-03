import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

type MerchantShipment = {
  productName: string;
  quantity: number;
  status: "dispatched" | "delivered";
  carrier: string | null;
  trackingNumber: string | null;
  dispatchedAt: string | null;
  deliveredAt: string | null;
};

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
  shipments: MerchantShipment[] | null;
};

function parseShipments(value: unknown): MerchantShipment[] {
  if (!Array.isArray(value) || value.length > 10) throw new Error("Invalid shipment list.");
  const optionalText = (value: unknown, max: number): value is string | null =>
    value === null || (typeof value === "string" && value.length <= max);
  const optionalDate = (value: unknown): value is string | null =>
    value === null || (typeof value === "string" && Number.isFinite(Date.parse(value)));

  return value.map((shipment) => {
    if (!shipment || typeof shipment !== "object") throw new Error("Invalid shipment.");
    const { productName, quantity, status, carrier, trackingNumber, dispatchedAt, deliveredAt } = shipment;
    if (typeof productName !== "string" || productName.length > 200 ||
      !Number.isSafeInteger(quantity) || quantity < 1 ||
      (status !== "dispatched" && status !== "delivered") ||
      !optionalText(carrier, 120) || !optionalText(trackingNumber, 200) ||
      !optionalDate(dispatchedAt) || !optionalDate(deliveredAt)) throw new Error("Invalid shipment.");
    return { productName, quantity, status, carrier, trackingNumber, dispatchedAt, deliveredAt };
  });
}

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
    // Older merchant Lambda versions returned the order summary without shipments.
    let shipments = null;
    if (order.shipments !== undefined) {
      try {
        shipments = parseShipments(order.shipments);
      } catch {
        return null;
      }
    }
    result.push({ orderNumber, market, currency, total, orderStatus, paymentStatus, fulfilmentStatus, createdAt, preview, openReturns, shipments });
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
         AND r.status IN ('requested', 'approved', 'received')) AS "openReturns",
      (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'productName', s.product_name, 'quantity', s.quantity, 'status', s.execution_status,
        'carrier', s.carrier, 'trackingNumber', s.tracking_number,
        'dispatchedAt', to_char(s.dispatched_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'deliveredAt', to_char(s.delivered_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      ) ORDER BY s.activity_at DESC, s.id DESC), '[]'::jsonb)
      FROM (
        SELECT a.id, left(i.product_name, 200) AS product_name, a.quantity, a.execution_status,
          left(a.carrier, 120) AS carrier, left(a.tracking_number, 200) AS tracking_number,
          a.dispatched_at, a.delivered_at,
          COALESCE(a.delivered_at, a.dispatched_at, a.updated_at) AS activity_at
        FROM public.commerce_fulfilment_plans p
        JOIN public.commerce_fulfilment_allocations a
          ON a.tenant_id = p.tenant_id AND a.fulfilment_plan_id = p.id
        JOIN public.commerce_order_items i
          ON i.tenant_id = p.tenant_id AND i.order_id = p.order_id AND i.id = a.order_item_id
        WHERE p.tenant_id = o.tenant_id AND p.order_id = o.id
          AND a.execution_status IN ('dispatched', 'delivered')
        ORDER BY activity_at DESC, a.id DESC
        LIMIT 10
      ) s) AS shipments
    FROM public.commerce_orders o
    WHERE o.tenant_id = $1::uuid AND o.store_id = $2::uuid
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT 50
  `, [context.tenantId, context.store.id]);
  const orders = parseMerchantOrders(rows);
  if (!orders) throw new Error("Stored order summary is invalid.");
  return orders;
}
