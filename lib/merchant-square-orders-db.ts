import { merchantSquareOrderIdentity } from "./merchant-square-order-reference";
import { finishPreviewStock } from "./merchant-preview-stock-db";
import { createHash } from "node:crypto";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";
import { parseMerchantVariantSelection, type MerchantVariantSelection } from "./merchant-variants";
import { firstProductSlug } from "./merchant-first-product-db";
import { hammyMappedSkus } from "./hammy-merchant-listing-edit";
import { hammySquareTestAddress, parseHammySquareVariant } from "./merchant-square-quote";

export type MerchantSquareOrder = {
  storeId: string;
  productId: string;
  productName: string;
  squareOrderId: string;
  paymentId: string;
  amountMinor: number;
  priceMinor: number;
  deliveryMinor: number;
  variantSku?: string;
  manualVariant?: MerchantVariantSelection;
  stockAttempt?: string;
};

export function parseMerchantSquareOrder(value: unknown): MerchantSquareOrder {
  if (!value || typeof value !== "object") throw new Error("Invalid Square order.");
  const order = value as Partial<MerchantSquareOrder>;
  const manualVariant = order.manualVariant === undefined ? undefined : parseMerchantVariantSelection(order.manualVariant);
  const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
  const reference = /^[A-Za-z0-9_-]{1,192}$/;
  if (typeof order.storeId !== "string" || !uuid.test(order.storeId) ||
      typeof order.productId !== "string" || !uuid.test(order.productId) ||
      typeof order.squareOrderId !== "string" || !reference.test(order.squareOrderId) ||
      typeof order.paymentId !== "string" || !reference.test(order.paymentId) ||
      typeof order.productName !== "string" || !order.productName.trim() || order.productName.length > 200 ||
      typeof order.priceMinor !== "number" || !Number.isSafeInteger(order.priceMinor) || order.priceMinor <= 0 ||
      typeof order.deliveryMinor !== "number" || !Number.isSafeInteger(order.deliveryMinor) || order.deliveryMinor < 0 ||
      !Number.isSafeInteger(order.amountMinor) || order.amountMinor !== order.priceMinor + order.deliveryMinor ||
      (order.stockAttempt !== undefined && (!manualVariant || typeof order.stockAttempt !== "string" || !uuid.test(order.stockAttempt))) ||
      (order.variantSku !== undefined && !parseHammySquareVariant(order.variantSku)) || manualVariant === null || (manualVariant && order.variantSku)) {
    throw new Error("Invalid Square order.");
  }
  return { ...order, ...(manualVariant ? { manualVariant } : {}) } as MerchantSquareOrder;
}

export async function recordMerchantSquareOrder(
  client: StoreDatabaseClient, context: { tenantId: string; store: Pick<StoreRequestContext["store"], "id"> }, order: MerchantSquareOrder,
) {
  const { tenantId, store } = context;
  if (order.storeId !== store.id) return false;

  const { orderKey, orderNumber } = merchantSquareOrderIdentity(order.squareOrderId);
  const fingerprint = createHash("sha256").update(JSON.stringify([
    order.storeId, order.productId, order.productName, order.squareOrderId, order.paymentId,
    order.amountMinor, order.priceMinor, order.deliveryMinor,
    ...(order.variantSku ? [order.variantSku] : []),
    ...(order.manualVariant ? [order.manualVariant.sku, order.manualVariant.size] : []),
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
    SELECT listing.product_id, listing.merchant_sku, store.slug AS store_slug,
      catalogue.slug AS product_slug, variant.sku AS variant_sku, variant.option_values AS variant_options
    FROM public.tenant_catalogue_products listing
    JOIN public.stores store ON store.tenant_id = listing.tenant_id AND store.id = listing.store_id
    JOIN public.catalogue_products catalogue ON catalogue.id = listing.product_id
    LEFT JOIN public.catalogue_product_variants variant ON variant.product_id = listing.product_id AND variant.sku = $4
    JOIN public.tenant_product_markets market
      ON market.tenant_id = listing.tenant_id AND market.tenant_catalogue_product_id = listing.id
    WHERE listing.tenant_id = $1 AND listing.store_id = $2 AND listing.id = $3
      AND market.market_code = 'GB' AND market.currency_code = 'GBP'
  `, [tenantId, store.id, order.productId, order.variantSku ?? null]);
  if (product.rows.length !== 1) return false;
  const listing = product.rows[0];
  let selectedOptions: Record<string, string> = {};
  if (order.manualVariant) {
    if (typeof listing.product_slug !== "string" ||
        !(listing.product_slug === firstProductSlug(store.id) || listing.product_slug.startsWith("merchant-draft-"))) return false;
    selectedOptions = { size: order.manualVariant.size };
  } else if (order.variantSku) {
    const options = listing.variant_options as { colour?: unknown; size?: unknown } | null;
    if (listing.store_slug !== "hammy" || listing.variant_sku !== order.variantSku || typeof listing.product_slug !== "string" ||
        !hammyMappedSkus(listing.product_slug).includes(order.variantSku) ||
        typeof options?.colour !== "string" || typeof options?.size !== "string") return false;
    selectedOptions = { color: options.colour, size: options.size };
  }

  if (order.stockAttempt && order.manualVariant && !await finishPreviewStock(client, { tenantId, storeId: store.id },
    order.stockAttempt, { market: "GB", orderId: order.squareOrderId, productId: order.productId, sku: order.manualVariant.sku }, { paidOrder: orderNumber })) return false;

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
      idempotency_key, request_fingerprint, delivery_address
    ) VALUES (
      $1, $2, $3, $4, 'GB', 'GBP', 'confirmed', 'paid', 'unfulfilled', 'Square Sandbox', 'square-sandbox@example.invalid',
      $5::numeric / 100, $6::numeric / 100, 0, $7::numeric / 100, 'preview', $8, $9, $10::jsonb
    ) RETURNING id
  `, [tenantId, store.id, customer.rows[0].id, orderNumber, order.priceMinor, order.deliveryMinor, order.amountMinor,
    orderKey, fingerprint, order.variantSku ? JSON.stringify(hammySquareTestAddress) : null]);
  const orderId = recorded.rows[0].id;
  await client.query(`
    INSERT INTO public.commerce_order_items (
      tenant_id, order_id, tenant_catalogue_product_id, product_id, product_name, merchant_sku, quantity,
      unit_price, line_total, currency_code, selected_options
    ) VALUES ($1, $2, $3, $4, $5, $6, 1, $7::numeric / 100, $7::numeric / 100, 'GBP', $8::jsonb)
  `, [tenantId, orderId, order.productId, listing.product_id, order.productName, order.manualVariant?.sku ?? order.variantSku ?? listing.merchant_sku, order.priceMinor,
    JSON.stringify(selectedOptions)]);
  await client.query(`
    INSERT INTO public.commerce_payment_attempts (
      tenant_id, order_id, provider, idempotency_key, provider_reference, status, amount, currency_code, provider_payload
    ) VALUES ($1, $2, 'square', $3, $4, 'captured', $5::numeric / 100, 'GBP', $6::jsonb)
  `, [tenantId, orderId, "square-sandbox:" + orderId, order.paymentId, order.amountMinor,
    JSON.stringify({ squareOrderId: order.squareOrderId, mode: "sandbox" })]);
  return true;
}
