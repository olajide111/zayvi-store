import { randomUUID } from "node:crypto";
import { readMerchantDelivery } from "./merchant-delivery-db";
import { listMerchantDraftProducts, readFirstMerchantProduct } from "./merchant-first-product-db";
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

async function readQuote(client: StoreDatabaseClient, context: StoreRequestContext, productId?: string) {
  const product = productId === undefined
    ? await readFirstMerchantProduct(client, context)
    : (await listMerchantDraftProducts(client, context)).find(item => item.id === productId);
  const delivery = await readMerchantDelivery(client, context, "NG");
  if (product?.market !== "NG" || !delivery?.settings) return null;
  return {
    product: product.name,
    area: delivery.settings.area,
    priceMinor: minorUnits(product.price),
    deliveryMinor: minorUnits(delivery.settings.fee),
  };
}

export async function readTestCheckout(client: StoreDatabaseClient, context: StoreRequestContext, productId?: string): Promise<TestCheckout> {
  const order = await readOrder(client, context);
  const { connection } = await readMerchantKredalSetup(client, context);
  if (connection?.status !== "active" || (order && order.connectionId !== connection.id)) {
    return { quote: null, order: null };
  }
  const quote = order && (productId === undefined || order.productId === productId)
    ? order.quote
    : await readQuote(client, context, productId);
  return { quote, order };
}

async function writeOrder(client: StoreDatabaseClient, context: StoreRequestContext, order: TestCheckoutOrder) {
  const { rows } = await client.query(`
    UPDATE public.stores SET setup_profile=jsonb_set(setup_profile,'{merchantTestCheckout}',$3::jsonb)
    WHERE tenant_id=$1::uuid AND id=$2::uuid RETURNING id
  `, [context.tenantId, context.store.id, JSON.stringify(order)]);
  if (rows.length !== 1) throw new Error("Test checkout could not be saved.");
}

export async function startTestCheckout(
  client: StoreDatabaseClient, context: StoreRequestContext, previousReference?: string, productId?: string,
): Promise<TestCheckout> {
  const existing = await readOrder(client, context);
  const { connection } = await readMerchantKredalSetup(client, context);
  if (connection?.status !== "active" || (existing && existing.connectionId !== connection.id)) {
    throw new Error("An active Nigeria test connection is required.");
  }
  if (previousReference === undefined) {
    if (existing) {
      if (productId !== undefined && existing.productId !== productId) {
        throw new Error("Finish the current test payment before changing products.");
      }
      return { quote: existing.quote, order: existing };
    }
  } else if (existing?.reference !== previousReference || !existing.payment || existing.payment.status === "pending") {
    throw new Error("Only the current completed test checkout can be replaced.");
  }

  const selection = productId ?? existing?.productId;
  const quote = await readQuote(client, context, selection);
  if (!quote) throw new Error("Choose a Nigeria catalogue product and set Nigeria delivery.");
  // This record stays in the private workspace, outside commerce orders and stock fulfilment.
  const order = { quote, connectionId: connection.id, reference: "zayvi-test-" + randomUUID(), payment: null,
    ...(selection ? { productId: selection } : {}) };
  await writeOrder(client, context, order);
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

  const previous = order.payment?.status;
  if (previous === "refunded" ||
      (previous === "partially_refunded" && payment.status !== "refunded") ||
      (previous === "paid" && !["refunded", "partially_refunded"].includes(payment.status)) ||
      (previous && previous !== "pending" && payment.status === "pending")) {
    return { quote: order.quote, order };
  }
  const saved = { ...order, payment };
  await writeOrder(client, context, saved);
  return { quote: saved.quote, order: saved };
}
