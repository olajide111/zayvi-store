import { createHash } from "node:crypto";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

export type MerchantSquareOrder = {
  storeId: string;
  productId: string;
  productName: string;
  squareOrderId: string;
  paymentId: string;
  amountMinor: number;
  priceMinor: number;
  deliveryMinor: number;
};

export function parseMerchantSquareOrder(value: unknown): MerchantSquareOrder {
  if (!value || typeof value !== "object") throw new Error("Invalid Square order.");
  const order = value as Partial<MerchantSquareOrder>;
  const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
  const reference = /^[A-Za-z0-9_-]{1,192}$/;
  if (typeof order.storeId !== "string" || !uuid.test(order.storeId) ||
      typeof order.productId !== "string" || !uuid.test(order.productId) ||
      typeof order.squareOrderId !== "string" || !reference.test(order.squareOrderId) ||
      typeof order.paymentId !== "string" || !reference.test(order.paymentId) ||
      typeof order.productName !== "string" || !order.productName.trim() || order.productName.length > 200 ||
      typeof order.priceMinor !== "number" || !Number.isSafeInteger(order.priceMinor) || order.priceMinor <= 0 ||
      typeof order.deliveryMinor !== "number" || !Number.isSafeInteger(order.deliveryMinor) || order.deliveryMinor < 0 ||
      !Number.isSafeInteger(order.amountMinor) || order.amountMinor !== order.priceMinor + order.deliveryMinor) {
    throw new Error("Invalid Square order.");
  }
  return order as MerchantSquareOrder;
}

export async function recordMerchantSquareOrder(
  client: StoreDatabaseClient, context: StoreRequestContext, order: MerchantSquareOrder,
) {
  const { tenantId, store } = context;
  if (order.storeId !== store.id) return false;

  const digest = createHash("sha256").update(order.squareOrderId).digest("hex");
  const orderKey = "merchant-square:" + digest;
  const orderNumber = "SQ-TEST-" + digest.slice(0, 32);
  const fingerprint = createHash("sha256").update(JSON.stringify([
    order.storeId, order.productId, order.productName, order.squareOrderId, order.paymentId,
    order.amountMinor, order.priceMinor, order.deliveryMinor,
  ])).digest("hex");
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [tenantId + ":" + orderKey]);
  const replay = await client.query(`
    SELECT request_fingerprint, store_id, source
    FROM public.commerce_orders WHERE tenant_id = $1 AND idempotency_key = $2
  `, [tenantId, orderKey]);
  if (replay.rows.length) {
    const existing = replay.rows[0];
    return existing.store_id === store.id && existing.source === "preview" && existing.request_fingerprint === fingerprint;
  }

  const product = await client.query(`
    SELECT listing.product_id, listing.merchant_sku
    FROM public.tenant_catalogue_products listing
    JOIN public.tenant_product_markets market
      ON market.tenant_id = listing.tenant_id AND market.tenant_catalogue_product_id = listing.id
    WHERE listing.tenant_id = $1 AND listing.store_id = $2 AND listing.id = $3
      AND market.market_code = 'GB' AND market.currency_code = 'GBP'
  `, [tenantId, store.id, order.productId]);
  if (product.rows.length !== 1) return false;

  const customer = await client.query(`
    INSERT INTO public.commerce_customers (tenant_id, store_id, email, display_name, first_order_at, last_order_at)
    VALUES ($1, $2, 'square-sandbox@example.invalid', 'Square Sandbox', now(), now())
    ON CONFLICT (tenant_id, store_id, email) DO UPDATE SET last_order_at = now()
    RETURNING id
  `, [tenantId, store.id]);
  const recorded = await client.query(`
    INSERT INTO public.commerce_orders (
      tenant_id, store_id, customer_id, order_number, market_code, currency_code, order_status, payment_status,
      fulfilment_status, customer_name, customer_email, subtotal, shipping_total, tax_total, total, source,
      idempotency_key, request_fingerprint
    ) VALUES (
      $1, $2, $3, $4, 'GB', 'GBP', 'confirmed', 'paid', 'unfulfilled', 'Square Sandbox', 'square-sandbox@example.invalid',
      $5::numeric / 100, $6::numeric / 100, 0, $7::numeric / 100, 'preview', $8, $9
    ) RETURNING id
  `, [tenantId, store.id, customer.rows[0].id, orderNumber, order.priceMinor, order.deliveryMinor, order.amountMinor, orderKey, fingerprint]);
  const orderId = recorded.rows[0].id;
  await client.query(`
    INSERT INTO public.commerce_order_items (
      tenant_id, order_id, tenant_catalogue_product_id, product_id, product_name, merchant_sku, quantity,
      unit_price, line_total, currency_code, selected_options
    ) VALUES ($1, $2, $3, $4, $5, $6, 1, $7::numeric / 100, $7::numeric / 100, 'GBP', '{}'::jsonb)
  `, [tenantId, orderId, order.productId, product.rows[0].product_id, order.productName, product.rows[0].merchant_sku, order.priceMinor]);
  await client.query(`
    INSERT INTO public.commerce_payment_attempts (
      tenant_id, order_id, provider, idempotency_key, provider_reference, status, amount, currency_code, provider_payload
    ) VALUES ($1, $2, 'square', $3, $4, 'captured', $5::numeric / 100, 'GBP', $6::jsonb)
  `, [tenantId, orderId, "square-sandbox:" + orderId, order.paymentId, order.amountMinor,
    JSON.stringify({ squareOrderId: order.squareOrderId, mode: "sandbox" })]);
  return true;
}
