import { finishPreviewStock, holdPreviewStock } from "./merchant-preview-stock-db";
import { parsePreviewStockReleaseReason } from "./merchant-preview-stock-history";
import { randomUUID } from "node:crypto";
import { merchantVariantPrice, selectMerchantVariant } from "./merchant-variants";
import { readMerchantDelivery } from "./merchant-delivery-db";
import { listMerchantDraftProducts } from "./merchant-first-product-db";
import { readMerchantKredalSetup } from "./merchant-kredal-connection-db";
import {
  parseTestCheckoutOrder, type TestCheckout, type TestCheckoutOrder, type TestCheckoutPayment,
} from "./merchant-test-checkout";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

async function readOrder(client: StoreDatabaseClient, context: StoreRequestContext) {
  const { rows } = await client.query(`
    SELECT setup_profile->'merchantTestCheckout' AS checkout
    FROM public.stores WHERE tenant_id=$1::uuid AND id=$2::uuid
  `, [context.tenantId, context.store.id]);
  if (rows.length !== 1) throw new Error("Test checkout store is unavailable.");
  if (rows[0].checkout === null) return null;
  const order = parseTestCheckoutOrder(rows[0].checkout);
  if (!order) throw new Error("Stored test checkout is invalid.");
  return order;
}

function minorUnits(amount: string) {
  const [whole, fraction = ""] = amount.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

async function readQuote(client: StoreDatabaseClient, context: StoreRequestContext, productId?: string, variantSku?: string, marketplace = false) {
  const product = (await listMerchantDraftProducts(client, context))
    .find(item => item.market === "NG" && (productId === undefined || item.id === productId));
  const delivery = await readMerchantDelivery(client, context, "NG");
  if (product?.market !== "NG" || !delivery?.settings) return null;
  const variant = selectMerchantVariant(product.variants, variantSku);
  if (variant === null) return null;
  return {
    productId: product.id,
    stock: product.variants?.find(item => item.sku === variant?.sku)?.stock ?? 0,
    quote: {
      product: product.name,
      ...(variant ? { variant } : {}),
      area: delivery.settings.area,
      priceMinor: minorUnits(marketplace ? product.price : merchantVariantPrice(product.price, product.variants, variant?.sku)),
      deliveryMinor: minorUnits(delivery.settings.fee),
    },
  };
}

function usableOrder(order: TestCheckoutOrder | null, connectionId: string) {
  if (order?.connectionId !== connectionId) return null;
  return order.payeeVerified || (order.payment && order.payment.status !== "pending") ? order : null;
}

export async function readTestCheckout(client: StoreDatabaseClient, context: StoreRequestContext, productId?: string, variantSku?: string, marketplace = false): Promise<TestCheckout> {
  const stored = await readOrder(client, context);
  const { connection } = await readMerchantKredalSetup(client, context);
  if (connection?.status !== "active") {
    return { quote: null, order: null };
  }
  const order = usableOrder(stored, connection.id);
  const quote = order && (productId === undefined || (order.productId === productId && order.quote.variant?.sku === variantSku && Boolean(order.marketplace) === marketplace))
    ? order.quote
    : (await readQuote(client, context, productId, variantSku, marketplace))?.quote ?? null;
  return { quote, order };
}

export async function writeTestCheckoutOrder(
  client: StoreDatabaseClient, tenantId: string, storeId: string, order: TestCheckoutOrder,
  { completed = order, membershipId }: { completed?: TestCheckoutOrder; membershipId?: string } = {},
) {
  const payment = completed.payment;
  const summary = payment && ['paid', 'partially_refunded', 'refunded'].includes(payment.status)
    ? { status: payment.status, checkout: completed, totalMinor: completed.quote.priceMinor + completed.quote.deliveryMinor,
      ...(completed.quote.variant ? { variant: completed.quote.variant } : {}) } : null;
  const { rows } = await client.query(`
    UPDATE public.stores AS s SET setup_profile = CASE WHEN $5::jsonb IS NULL
      THEN jsonb_set(setup_profile,'{merchantTestCheckout}',$3::jsonb)
      ELSE jsonb_set(
        jsonb_set(setup_profile,'{merchantTestCheckout}',$3::jsonb),
        '{merchantKredalTestHistory}',
        COALESCE(setup_profile->'merchantKredalTestHistory', '{}'::jsonb) ||
          jsonb_build_object($4::text, $5::jsonb || jsonb_build_object(
            'createdAt', COALESCE(setup_profile->'merchantKredalTestHistory'->($4::text)->>'createdAt',
              to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
          ))
      ) END
    WHERE s.tenant_id=$1::uuid AND s.id=$2::uuid
      AND EXISTS (
        SELECT 1 FROM public.commerce_payment_connections AS c
        WHERE c.tenant_id=s.tenant_id AND c.store_id=s.id AND c.platform='kredal'
          AND c.external_connection_id=$6 AND c.status='active' AND c.metadata->>'mode'='test'
      )
    RETURNING s.id
  `, [tenantId, storeId, JSON.stringify(order), completed.reference, summary && JSON.stringify(summary), completed.connectionId]);
  if (rows.length !== 1) return false;
  if (completed.stockHeldUntil && payment && (payment.status === "paid" || parsePreviewStockReleaseReason(payment.status))) {
    const outcome = payment.status === "paid" ? { paidOrder: completed.reference } : { unpaid: payment.status, membershipId };
    await finishPreviewStock(client, { tenantId, storeId }, completed.reference, { market: "NG" }, outcome);
  }
  return true;
}

export async function startTestCheckout(
  client: StoreDatabaseClient, context: StoreRequestContext, previousReference?: string, productId?: string, variantSku?: string, marketplace = false,
): Promise<TestCheckout> {
  const stored = await readOrder(client, context);
  const { connection } = await readMerchantKredalSetup(client, context);
  if (connection?.status !== "active") {
    throw new Error("An active Nigeria test connection is required.");
  }
  const existing = usableOrder(stored, connection.id);
  const abandoned = existing?.stockHeldUntil && !existing.payment && existing.stockHeldUntil <= Date.now();
  if (abandoned && existing) {
    await finishPreviewStock(client, { tenantId: context.tenantId, storeId: context.store.id }, existing.reference, { market: "NG" });
  }
  if (previousReference === undefined) {
    if (existing && !abandoned) {
      if (productId !== undefined && (existing.productId !== productId || existing.quote.variant?.sku !== variantSku || Boolean(existing.marketplace) !== marketplace)) {
        throw new Error("Finish the current test payment before changing the selection.");
      }
      if (existing.stockHeldUntil && (!existing.payment || existing.payment.status === "pending")) {
        return { quote: existing.quote, order: null, stock: "held" };
      }
      return { quote: existing.quote, order: existing };
    }
  } else if (existing?.reference !== previousReference || (!abandoned && (!existing.payment || existing.payment.status === "pending"))) {
    throw new Error("Only the current completed test checkout can be replaced.");
  }

  const selection = productId ?? existing?.productId;
  const marketListing = productId === undefined ? Boolean(existing?.marketplace) : marketplace;
  const selected = await readQuote(client, context, selection, productId === undefined ? existing?.quote.variant?.sku : variantSku, marketListing);
  if (!selected) throw new Error("Choose a Nigeria catalogue product and set Nigeria delivery.");
  // This record stays in the private workspace, outside commerce orders and stock fulfilment.
  const reference = "zayvi-test-" + randomUUID();
  const variant = selected.quote.variant;
  const hold = variant ? await holdPreviewStock(client, { tenantId: context.tenantId, storeId: context.store.id }, {
    reference, productId: selected.productId, sku: variant.sku, market: "NG",
  }, selected.stock) : null;
  if (hold && hold.state !== "held") return { quote: selected.quote, order: null, stock: hold.state === "blocked" ? "held" : "unavailable" };
  const order = { payeeVerified: true as const, quote: selected.quote, productId: selected.productId, connectionId: connection.id,
    reference, payment: null, ...(marketListing ? { marketplace: true as const } : {}),
    ...(hold?.state === "held" ? { stockHeldUntil: hold.expiresAt } : {}) };
  if (!await writeTestCheckoutOrder(client, context.tenantId, context.store.id, order, { completed: existing ?? order })) {
    throw new Error("Test checkout could not be saved.");
  }
  return { quote: order.quote, order };
}

export async function saveTestCheckoutPayment(
  client: StoreDatabaseClient, context: StoreRequestContext, payment: TestCheckoutPayment,
): Promise<TestCheckout> {
  const { order } = await readTestCheckout(client, context);
  if (!order || order.reference !== payment.reference ||
      (order.payment && order.payment.paymentId !== payment.paymentId)) {
    throw new Error("Kredal payment does not match the reserved test checkout.");
  }

  if (!order.payment && payment.status === "pending" && order.stockHeldUntil && order.stockHeldUntil <= Date.now()) {
    throw new Error("The test stock hold expired before the checkout link could open.");
  }
  const previous = order.payment?.status;
  if (order.stockHeldUntil && previous && ["failed", "expired", "cancelled"].includes(previous)) {
    return { quote: order.quote, order };
  }
  if (previous === "refunded" ||
      (previous === "partially_refunded" && payment.status !== "refunded") ||
      (previous === "paid" && !["refunded", "partially_refunded"].includes(payment.status)) ||
      (previous && previous !== "pending" && payment.status === "pending")) {
    return { quote: order.quote, order };
  }
  const saved = { ...order, payment };
  if (!await writeTestCheckoutOrder(client, context.tenantId, context.store.id, saved, { membershipId: context.membershipId })) {
    throw new Error("Test checkout could not be saved.");
  }
  return { quote: saved.quote, order: saved };
}
