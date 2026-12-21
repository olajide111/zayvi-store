import { merchantOrderReference } from "./merchant-order-links";
import { parseTestReturnProgress, type TestReturnProgress } from "./merchant-test-return";
import { parseMerchantVariantSelection, type MerchantVariantSelection } from "./merchant-variants";
import { parseSupplierSource, type MerchantSupplierSource } from "./merchant-first-product";
import { applyFulfilmentExecution } from "../infra/lambda/fulfilment-execution";
import { hasTenantPermission } from "./tenant-permissions";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

type MerchantShipment = {
  productName: string;
  quantity: number;
  status: "pending" | "dispatched" | "delivered";
  orderId?: string;
  allocationId?: string;
  nextAction?: "dispatch" | "deliver";
  carrier: string | null;
  trackingNumber: string | null;
  dispatchedAt: string | null;
  deliveredAt: string | null;
};

type MerchantReturn = {
  reference: string;
  status: string;
  refundStatus: string;
  requestedAt: string;
};

export type SupplierDelivery = {
  recipient: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postcode: string;
  countryCode: "GB" | "NG";
};

function parseSupplierDelivery(value: unknown): SupplierDelivery | undefined {
  if (!value || typeof value !== "object") return;
  const { recipient, line1, line2, city, region, postcode, countryCode } = value as Record<string, unknown>;
  if (countryCode !== "GB" && countryCode !== "NG") return;
  const field = (v: unknown) => typeof v === "string" && v.length <= 120 && !/[\u0000-\u001f\u007f]/.test(v) ? v.trim() : "";
  return { recipient: field(recipient), line1: field(line1), line2: field(line2),
    city: field(city), region: field(region), postcode: field(postcode), countryCode };
}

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
  items?: Array<{ name: string; quantity: number }>;
  testReturnAvailable?: boolean;
  testRestockAvailable?: boolean;
  testReturn?: TestReturnProgress;
  testVariants?: MerchantVariantSelection[];
  shipments: MerchantShipment[] | null;
  returns: MerchantReturn[] | null;
  supplierDelivery?: SupplierDelivery;
  supplierPurchases?: Array<{ itemId: string; name: string; quantity: number; reference: string }>;
  supplierItems?: Array<{ id: string; name: string; quantity: number; source: MerchantSupplierSource }>;
};

const idPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

export type MerchantSupplierPurchase = { itemId: string; reference: string };

export function parseSupplierPurchase(value: unknown): MerchantSupplierPurchase | null {
  if (!value || typeof value !== "object") return null;
  const { itemId, reference } = value as Record<string, unknown>;
  if (typeof itemId !== "string" || !idPattern.test(itemId) || typeof reference !== "string" ||
      /\p{Cc}/u.test(reference)) return null;
  const trimmed = reference.trim();
  return trimmed.length > 0 && trimmed.length <= 120 ? { itemId, reference: trimmed } : null;
}

export async function recordMerchantSupplierPurchase(
  client: StoreDatabaseClient,
  context: StoreRequestContext,
  purchase: MerchantSupplierPurchase,
) {
  if (context.store.status !== "active" || !hasTenantPermission(context.role, "orders.manage")) {
    throw new Error("Supplier purchases require an active store and order management access.");
  }

  // Lock the customer order before looking for a previous confirmation or recording a purchase.
  const { rows: [item] } = await client.query(`
    SELECT o.market_code, listing.listing_overrides->'supplier' AS source
    FROM public.commerce_order_items i
    JOIN public.commerce_orders o ON o.tenant_id = i.tenant_id AND o.id = i.order_id
    LEFT JOIN public.tenant_catalogue_products listing
      ON listing.tenant_id = i.tenant_id AND listing.id = i.tenant_catalogue_product_id
      AND listing.store_id = o.store_id AND listing.listing_overrides->>'fulfilment' = 'supplier_fulfilled'
    WHERE i.tenant_id = $1 AND o.store_id = $2 AND i.id = $3
      AND o.source <> 'preview' AND o.payment_status = 'paid' AND o.order_status = 'confirmed'
      AND o.fulfilment_status = 'unfulfilled'
    FOR UPDATE OF o
  `, [context.tenantId, context.store.id, purchase.itemId]);

  if (!item) throw new Error("This order line is no longer eligible for a supplier purchase.");

  const { rows: [recorded] } = await client.query(`
    SELECT metadata->>'supplierReference' AS reference
    FROM public.commerce_operations_audit_events
    WHERE tenant_id = $1 AND entity_type = 'commerce_order_item' AND entity_id = $2
      AND action = 'supplier_purchase_recorded'
    LIMIT 1
  `, [context.tenantId, purchase.itemId]);
  if (recorded) {
    if (recorded.reference === purchase.reference) return true as const;
    throw new Error("A different supplier reference has already been recorded.");
  }

  if (!parseSupplierSource(item.source)) throw new Error("The order line has no valid supplier listing.");

  await client.query(`
    INSERT INTO public.commerce_operations_audit_events
      (tenant_id, actor_type, actor_reference, action, entity_type, entity_id, market_code, summary, metadata)
    VALUES ($1, 'admin', $2, 'supplier_purchase_recorded', 'commerce_order_item', $3, $4,
      'Merchant recorded supplier purchase', jsonb_build_object('supplierReference', $5::text))
  `, [context.tenantId, context.membershipId, purchase.itemId, item.market_code, purchase.reference]);
  return true as const;
}

export type MerchantShipmentUpdate = {
  orderId: string;
  allocationId: string;
  action: "dispatch" | "deliver";
  carrier: string | null;
  trackingNumber: string | null;
};

export function parseShipmentUpdate(value: unknown): MerchantShipmentUpdate | null {
  if (typeof value !== "object" || value === null) return null;
  const { orderId, allocationId, action, carrier, trackingNumber } = value as Record<string, unknown>;
  if (typeof orderId !== "string" || !idPattern.test(orderId) ||
    typeof allocationId !== "string" || !idPattern.test(allocationId)) return null;
  if (action === "deliver" && carrier === null && trackingNumber === null) {
    return { orderId, allocationId, action, carrier, trackingNumber };
  }
  if (action !== "dispatch" || typeof carrier !== "string" || typeof trackingNumber !== "string" ||
    !carrier.trim() || carrier.length > 120 || !trackingNumber.trim() || trackingNumber.length > 180 ||
    /[\x00-\x1f\x7f]/.test(carrier + trackingNumber)) return null;
  return { orderId, allocationId, action, carrier: carrier.trim(), trackingNumber: trackingNumber.trim() };
}

export async function updateMerchantShipment(client: StoreDatabaseClient, context: StoreRequestContext, update: MerchantShipmentUpdate) {
  if (context.store.status !== "active") throw new Error("The store must be active to fulfil orders.");
  await applyFulfilmentExecution(client, context.tenantId, update.orderId, update.allocationId, {
    ...update, storeId: context.store.id, actor: `merchant:${context.membershipId}`,
  });
  return true;
}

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
      (status !== "pending" && status !== "dispatched" && status !== "delivered") ||
      !optionalText(carrier, 120) || !optionalText(trackingNumber, 200) ||
      !optionalDate(dispatchedAt) || !optionalDate(deliveredAt)) throw new Error("Invalid shipment.");
    const summary = { productName, quantity, status, carrier, trackingNumber, dispatchedAt, deliveredAt };
    const { orderId, allocationId, nextAction } = shipment;
    if (nextAction == null) return summary;
    if (!((nextAction === "dispatch" && status === "pending") || (nextAction === "deliver" && status === "dispatched")) ||
      typeof orderId !== "string" || !idPattern.test(orderId) || typeof allocationId !== "string" ||
      !idPattern.test(allocationId)) throw new Error("Invalid shipment action.");
    return { ...summary, orderId, allocationId, nextAction };
  });
}

function parseReturns(value: unknown): MerchantReturn[] {
  if (!Array.isArray(value) || value.length > 10) throw new Error("Invalid return list.");
  return value.map((entry) => {
    if (!entry || typeof entry !== "object") throw new Error("Invalid return.");
    const { reference, status, refundStatus, requestedAt } = entry;
    if (typeof reference !== "string" || !reference.trim() || reference.length > 120 ||
      !["requested", "approved", "rejected", "received", "completed", "cancelled"].includes(status) ||
      !["not_requested", "pending_provider", "partially_refunded", "refunded"].includes(refundStatus) ||
      typeof requestedAt !== "string" || !Number.isFinite(Date.parse(requestedAt))) throw new Error("Invalid return.");
    return { reference, status, refundStatus, requestedAt };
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
    // Earlier merchant Lambda versions omit some order details.
    try {
      const shipments = order.shipments === undefined ? null : parseShipments(order.shipments);
      const returns = order.returns === undefined ? null : parseReturns(order.returns);
      const supplierItems = Array.isArray(order.supplierItems) ? order.supplierItems.flatMap((item: unknown) => {
        if (!item || typeof item !== "object") return [];
        const { id, name, quantity, source: rawSource } = item as Record<string, unknown>;
        const source = parseSupplierSource(rawSource);
        return source && typeof id === "string" && idPattern.test(id) && typeof name === "string" && typeof quantity === "number" && Number.isSafeInteger(quantity) && quantity > 0
          ? [{ id, name, quantity, source }] : [];
      }) : [];
      const supplierDelivery = !preview && supplierItems.length ? parseSupplierDelivery(order.supplierDelivery) : undefined;
      const supplierPurchases = !preview && Array.isArray(order.supplierPurchases)
        ? order.supplierPurchases.flatMap((entry: unknown) => {
          if (!entry || typeof entry !== "object") return [];
          const purchase = parseSupplierPurchase(entry);
          const { name, quantity } = entry as Record<string, unknown>;
          return purchase && typeof name === "string" && typeof quantity === "number" && Number.isSafeInteger(quantity) && quantity > 0
            ? [{ ...purchase, name, quantity }] : [];
        }) : [];
      const testVariants = preview && Array.isArray(order.testVariants) ? order.testVariants.flatMap((item: unknown) => {
        const variant = parseMerchantVariantSelection(item);
        return variant ? [variant] : [];
      }) : [];
      const testReturn = preview ? parseTestReturnProgress(order.testReturn) : null;
      const items = Array.isArray(order.items) ? order.items.flatMap((item: unknown) => {
        if (!item || typeof item !== "object") return [];
        const { name, quantity } = item as Record<string, unknown>;
        return typeof name === "string" && name.length > 0 && name.length <= 200 &&
          typeof quantity === "number" && Number.isSafeInteger(quantity) && quantity > 0 ? [{ name, quantity }] : [];
      }) : [];
      const testRestockAvailable = paymentStatus === "refunded" && testReturn?.step === "refund" &&
        !testReturn.restockedAt && order.testRestockAvailable === true;
      result.push({ ...(items.length ? { items } : {}), ...(preview && order.testReturnAvailable === true ? { testReturnAvailable: true } : {}), ...(testRestockAvailable ? { testRestockAvailable: true } : {}), ...(testReturn ? { testReturn } : {}), ...(testVariants.length ? { testVariants } : {}), ...(supplierPurchases.length ? { supplierPurchases } : {}), ...(supplierDelivery ? { supplierDelivery } : {}), ...(supplierItems.length ? { supplierItems } : {}), orderNumber, market, currency, total, orderStatus, paymentStatus, fulfilmentStatus, createdAt, preview, openReturns, shipments, returns });
    } catch {
      return null;
    }
  }
  return result;
}

export async function listMerchantOrders(client: StoreDatabaseClient, context: StoreRequestContext, reference?: string) {
  if (reference !== undefined && !merchantOrderReference(reference)) throw new Error("Invalid order reference.");
  const { rows } = await client.query(`
    WITH commerce AS (
    SELECT o.order_number AS "orderNumber", o.market_code AS market, o.currency_code AS currency,
      o.total::text AS total, o.order_status AS "orderStatus", o.payment_status AS "paymentStatus",
      o.fulfilment_status AS "fulfilmentStatus", to_char(o.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "createdAt",
      (o.source = 'preview') AS preview,
      (SELECT count(*)::int FROM public.commerce_returns r
       WHERE r.tenant_id = o.tenant_id AND r.order_id = o.id
         AND r.status IN ('requested', 'approved', 'received')) AS "openReturns",
      (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'reference', left(r.return_number, 120), 'status', r.status, 'refundStatus', r.refund_status,
        'requestedAt', to_char(r.requested_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      ) ORDER BY r.updated_at DESC, r.id DESC), '[]'::jsonb)
      FROM (
        SELECT id, return_number, status, refund_status, requested_at, updated_at
        FROM public.commerce_returns
        WHERE tenant_id = o.tenant_id AND order_id = o.id
        ORDER BY updated_at DESC, id DESC
        LIMIT 10
      ) r) AS returns,
      (SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'productName', s.product_name, 'quantity', s.quantity, 'status', s.execution_status,
        'carrier', s.carrier, 'trackingNumber', s.tracking_number,
        'orderId', o.id, 'allocationId', s.id, 'nextAction', s.next_action,
        'dispatchedAt', to_char(s.dispatched_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'deliveredAt', to_char(s.delivered_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      ) ORDER BY (s.next_action IS NOT NULL) DESC, s.activity_at DESC, s.id DESC), '[]'::jsonb)
      FROM (
        SELECT candidates.* FROM (
          SELECT a.id, left(i.product_name, 200) AS product_name, a.quantity, a.execution_status,
            left(a.carrier, 120) AS carrier, left(a.tracking_number, 200) AS tracking_number,
            a.dispatched_at, a.delivered_at,
            COALESCE(a.delivered_at, a.dispatched_at, a.updated_at) AS activity_at,
            CASE WHEN $3::boolean AND p.status = 'approved' AND o.payment_status = 'paid'
              AND o.source <> 'preview' AND o.order_status = 'confirmed' AND o.fulfilment_status <> 'cancelled'
              AND a.source_type = 'own_stock' AND EXISTS (
                SELECT 1 FROM public.commerce_inventory_levels l
                JOIN public.commerce_inventory_locations loc ON loc.tenant_id = l.tenant_id AND loc.id = l.location_id
                WHERE l.tenant_id = a.tenant_id AND l.id = a.inventory_level_id
                  AND loc.store_id = o.store_id AND loc.location_type = 'own_stock'
                  AND i.tenant_catalogue_product_id = l.tenant_catalogue_product_id
              ) THEN CASE WHEN a.execution_status = 'pending' AND a.reservation_status = 'reserved' THEN 'dispatch'
                          WHEN a.execution_status = 'dispatched' THEN 'deliver' END
            END AS next_action
          FROM public.commerce_fulfilment_plans p
          JOIN public.commerce_fulfilment_allocations a
            ON a.tenant_id = p.tenant_id AND a.fulfilment_plan_id = p.id
          JOIN public.commerce_order_items i
            ON i.tenant_id = p.tenant_id AND i.order_id = p.order_id AND i.id = a.order_item_id
          WHERE p.tenant_id = o.tenant_id AND p.order_id = o.id
        ) candidates
        WHERE next_action IS NOT NULL OR execution_status IN ('dispatched', 'delivered')
        ORDER BY (next_action IS NOT NULL) DESC, activity_at DESC, id DESC
        LIMIT 10
      ) s) AS shipments,
      CASE WHEN o.payment_status = 'paid' AND o.order_status = 'confirmed'
        AND o.fulfilment_status = 'unfulfilled' THEN (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'id', items.id, 'name', items.product_name, 'quantity', items.quantity, 'source', listing.listing_overrides->'supplier'
        ) ORDER BY items.id), '[]'::jsonb)
        FROM public.commerce_order_items items
        JOIN public.tenant_catalogue_products listing
          ON listing.tenant_id = items.tenant_id AND listing.id = items.tenant_catalogue_product_id
          AND listing.store_id = o.store_id
        WHERE items.tenant_id = o.tenant_id AND items.order_id = o.id
          AND listing.listing_overrides->>'fulfilment' = 'supplier_fulfilled'
          AND listing.listing_overrides ? 'supplier'
      ) ELSE '[]'::jsonb END AS "supplierItems",
      CASE WHEN $3::boolean AND o.source <> 'preview' THEN (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'itemId', item.id, 'name', item.product_name, 'quantity', item.quantity,
          'reference', purchase.metadata->>'supplierReference'
        ) ORDER BY item.id), '[]'::jsonb)
        FROM public.commerce_order_items item
        JOIN public.commerce_operations_audit_events purchase
          ON purchase.tenant_id = item.tenant_id AND purchase.entity_type = 'commerce_order_item'
          AND purchase.entity_id = item.id AND purchase.action = 'supplier_purchase_recorded'
        WHERE item.tenant_id = o.tenant_id AND item.order_id = o.id
      ) ELSE '[]'::jsonb END AS "supplierPurchases",
      CASE WHEN $3::boolean AND o.source <> 'preview' AND o.payment_status = 'paid'
           AND o.order_status = 'confirmed' AND o.fulfilment_status = 'unfulfilled'
           AND o.market_code IN ('GB', 'NG')
      THEN jsonb_build_object('recipient', left(o.customer_name, 120), 'countryCode', o.market_code)
        || COALESCE(NULLIF(to_jsonb(o)->'delivery_address', 'null'::jsonb), '{}'::jsonb)
      END AS "supplierDelivery",
      CASE WHEN o.source = 'preview' THEN (
        SELECT jsonb_agg(jsonb_build_object('sku', i.merchant_sku, 'size', i.selected_options->>'size') ORDER BY i.id)
        FROM public.commerce_order_items i
        WHERE i.tenant_id = o.tenant_id AND i.order_id = o.id
          AND i.merchant_sku IS NOT NULL AND i.selected_options ? 'size'
      ) END AS "testVariants",
      (o.source = 'preview' AND o.order_number LIKE 'SQ-TEST-%' AND o.payment_status IN ('paid', 'partially_refunded', 'refunded')) AS "testReturnAvailable",
      CASE WHEN o.source = 'preview' THEN
        (SELECT s.setup_profile->'merchantTestReturns'->o.order_number FROM public.stores s WHERE s.tenant_id = o.tenant_id AND s.id = o.store_id)
      END AS "testReturn",
      CASE WHEN o.source = 'preview' AND o.payment_status = 'refunded' THEN (
        SELECT (s.setup_profile->'merchantPreviewStock'->'sales') ? o.order_number
        FROM public.stores s WHERE s.tenant_id = o.tenant_id AND s.id = o.store_id
      ) END AS "testRestockAvailable",
      CASE WHEN $4::text IS NOT NULL THEN (
        SELECT jsonb_agg(jsonb_build_object('name', line.product_name, 'quantity', line.quantity) ORDER BY line.id)
        FROM (SELECT i.id, left(i.product_name, 200) AS product_name, i.quantity
          FROM public.commerce_order_items i WHERE i.tenant_id = o.tenant_id AND i.order_id = o.id ORDER BY i.id LIMIT 100) line
      ) END AS items
    FROM public.commerce_orders o
    WHERE o.tenant_id = $1::uuid AND o.store_id = $2::uuid AND ($4::text IS NULL OR o.order_number = $4::text)
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT 50
    ), kredal AS (
      SELECT history.key AS "orderNumber", 'NG' AS market, 'NGN' AS currency,
        round((history.value->>'totalMinor')::numeric / 100, 2)::text AS total,
        'confirmed' AS "orderStatus", history.value->>'status' AS "paymentStatus",
        'unfulfilled' AS "fulfilmentStatus", history.value->>'createdAt' AS "createdAt",
        true AS preview, 0 AS "openReturns", '[]'::jsonb AS returns, '[]'::jsonb AS shipments, '[]'::jsonb AS "supplierItems", '[]'::jsonb AS "supplierPurchases", NULL::jsonb AS "supplierDelivery",
        jsonb_build_array(history.value->'variant') AS "testVariants",
        (history.value ? 'checkout' OR s.setup_profile->'merchantTestCheckout'->>'reference' = history.key) AS "testReturnAvailable",
        s.setup_profile->'merchantTestReturns'->history.key AS "testReturn",
        (s.setup_profile->'merchantPreviewStock'->'sales') ? history.key AS "testRestockAvailable",
        CASE WHEN $4::text IS NOT NULL THEN jsonb_build_array(jsonb_build_object('name',
          COALESCE(history.value->'checkout'->'quote'->>'product', CASE WHEN s.setup_profile->'merchantTestCheckout'->>'reference' = history.key
            THEN s.setup_profile->'merchantTestCheckout'->'quote'->>'product' END), 'quantity', 1)) END AS items
      FROM public.stores s
      CROSS JOIN LATERAL jsonb_each(COALESCE(s.setup_profile->'merchantKredalTestHistory', '{}'::jsonb)) history
      WHERE s.tenant_id = $1::uuid AND s.id = $2::uuid AND ($4::text IS NULL OR history.key = $4::text)
        AND NOT EXISTS (SELECT 1 FROM commerce c WHERE c."orderNumber" = history.key)
    )
    SELECT * FROM commerce
    UNION ALL
    SELECT * FROM kredal
    ORDER BY "createdAt" DESC, "orderNumber" DESC
    LIMIT 50
  `, [context.tenantId, context.store.id, context.store.status === "active" && hasTenantPermission(context.role, "orders.manage"), reference ?? null]);
  const orders = parseMerchantOrders(rows);
  if (!orders) throw new Error("Stored order summary is invalid.");
  return orders;
}
