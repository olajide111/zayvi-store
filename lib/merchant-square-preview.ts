import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { TestRefundTarget } from "./merchant-test-return";
import { merchantPreviewOrigin, squareSandboxConfigured } from "./merchant-preview-connection";
import { buildHammySquareQuote, buildMerchantSquareQuote, parseHammySquareVariant, parseMerchantCheckoutProduct } from "./merchant-square-quote";
import { isHammyMerchantStore } from "./hammy-merchant-catalogue";
import { storeMayUseConnection } from "./store-payment-scope";
import { readOlaMarketplaceCheckoutListing } from "./marketplace";
import type { getMerchantPreviewSession } from "@/app/platform/app/merchant-session";

export { squareSandboxConfigured } from "./merchant-preview-connection";

type SquareQuote = Omit<NonNullable<ReturnType<typeof buildMerchantSquareQuote>>, "productId"> & {
  productId?: string;
  variantSku?: string;
  variantLabel?: string;
  marketplace?: true;
  stockAttempt?: string;
};
type MerchantSession = NonNullable<Awaited<ReturnType<typeof getMerchantPreviewSession>>>;

export async function readSquareQuote(session: MerchantSession, token: string, productId?: string, variantSku?: string, useListingPrice = false): Promise<SquareQuote | null> {
  if (productId !== undefined && !parseMerchantCheckoutProduct(productId)) return null;
  const [product, delivery, store] = await Promise.all([
    productId === undefined
      ? session.runtime.firstProduct.read(token)
      : session.runtime.firstProduct.list(token).then(items => items.find(item => item.id === productId)),
    session.runtime.delivery.read(token, "GB"),
    session.runtime.readStore(token),
  ]);
  return store ? buildMerchantSquareQuote(store.id, product, delivery, productId, variantSku, useListingPrice) : null;
}

export async function readSquareSampleQuote(session: MerchantSession, token: string): Promise<SquareQuote | null> {
  const store = await session.runtime.readStore(token);
  if (!store) return null;
  return { storeId: store.id, product: "Sample UK product", productId: undefined, area: "United Kingdom", price: 1000,
    shipping: 395, total: 1395, revision: "square-sandbox-sample-v1" };
}

export async function readOlaMarketplaceSquareQuote(session: MerchantSession, token: string, productId: string, variantSku?: string): Promise<SquareQuote | null> {
  const listing = await readOlaMarketplaceCheckoutListing(session.runtime, token, "GB", productId);
  if (!listing) return null;
  const quote = await readSquareQuote(session, token, productId, variantSku, true);
  if (!quote || quote.product !== listing.name || quote.price !== Math.round(Number(listing.price) * 100)) return null;
  return { ...quote, marketplace: true };
}

export async function readHammySquareListing(session: MerchantSession, token: string, productId: string) {
  if (!parseMerchantCheckoutProduct(productId)) return null;
  const store = await session.runtime.readStore(token);
  if (!store || !isHammyMerchantStore(store)) return null;
  const catalogue = await session.runtime.firstProduct.readHammy(token);
  const listing = catalogue.listings.find(item => item.id === productId && item.status === "active" && item.ukPrice !== null);
  return listing?.details?.variants.some(variant => variant.available) ? { store, listing } : null;
}

export async function readHammySquareQuote(session: MerchantSession, token: string, productId: string, variantInput: unknown): Promise<SquareQuote | null> {
  const variantSku = parseHammySquareVariant(variantInput);
  if (!variantSku) return null;
  const [selection, delivery] = await Promise.all([
    readHammySquareListing(session, token, productId),
    session.runtime.delivery.read(token, "GB"),
  ]);
  return selection ? buildHammySquareQuote(selection.store.id, selection.listing, delivery, variantSku) : null;
}

export function squareQuoteFingerprint(quote: SquareQuote) {
  return createHash("sha256").update(JSON.stringify(quote)).digest("hex");
}

export async function createSquareSandboxLink(quote: SquareQuote, attemptId: string, sample: boolean, buyerOrderNumber?: string) {
  if (!squareSandboxConfigured() || (quote.variantSku && !storeMayUseConnection("hammy", "square")) ||
      (quote.marketplace && !storeMayUseConnection("ola", "square"))) {
    throw new Error("Square sandbox unavailable.");
  }
  const key = createHash("sha256").update(attemptId + ":" + squareQuoteFingerprint(quote)).digest("hex").slice(0, 40);
  const callback = new URL("/platform/app/workspace/checkout?squareReturned=1", merchantPreviewOrigin);
  if (sample || quote.productId) callback.searchParams.set("market", "GB");
  if (quote.productId) callback.searchParams.set("product", quote.productId);
  if (quote.marketplace) callback.searchParams.set("channel", "marketplace");
  if (quote.variantSku) {
    callback.searchParams.set("hammy", "1");
    callback.searchParams.set("variant", quote.variantSku);
  }
  if (quote.manualVariant) callback.searchParams.set("variant", quote.manualVariant.sku);
  if (buyerOrderNumber) {
    callback.pathname = "/checkout/square";
    callback.search = new URLSearchParams({ order: buyerOrderNumber }).toString();
  }
  const data = await squareRequest("/online-checkout/payment-links", {
    method: "POST",
    body: JSON.stringify({
      idempotency_key: key,
      quick_pay: {
        name: "Zayvi test order · " + quote.product,
        price_money: { amount: quote.total, currency: "GBP" },
        location_id: process.env.SQUARE_SANDBOX_LOCATION_ID,
      },
      checkout_options: { redirect_url: callback.href },
    }),
  });
  const url = new URL(data.payment_link?.url);
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      url.hostname !== "sandbox.square.link") {
    throw new Error("Square returned an unexpected checkout URL.");
  }
  const orderId = data.payment_link?.order_id;
  if (!validSquareId(orderId)) throw new Error("Square returned no order reference.");
  const linkId = data.payment_link?.id;
  if (quote.stockAttempt && !validSquareId(linkId)) throw new Error("Square returned no checkout link reference.");
  return { url: url.href, orderId, ...(validSquareId(linkId) ? { linkId } : {}) };
}

export const squareCheckoutCookie = "__Secure-zayvi-square-sandbox";
export const squareCheckoutMaxAge = 2 * 60 * 60;

async function squareRequest(path: string, request?: RequestInit) {
  if (!squareSandboxConfigured()) throw new Error("Square sandbox unavailable.");
  const response = await fetch("https://connect.squareupsandbox.com/v2" + path, {
    ...request,
    headers: {
      Authorization: `Bearer ${process.env.SQUARE_SANDBOX_ACCESS_TOKEN}`,
      "Square-Version": "2026-09-16",
      "Content-Type": "application/json",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    console.warn("Square sandbox API request failed", { resource: path.split("/")[1], status: response.status });
    throw new Error("Square sandbox request failed.");
  }
  return response.json();
}

function validSquareId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,192}$/.test(value);
}

export async function reconcileSquareSandboxHold(target: { orderId: string; linkId: string }, canExpire: boolean, amountMinor?: number) {
  const read = async () => {
    const { order } = await squareRequest("/orders/" + encodeURIComponent(target.orderId));
    if (order?.id !== target.orderId || order.location_id !== process.env.SQUARE_SANDBOX_LOCATION_ID) return null;
    if (amountMinor !== undefined && (order.total_money?.currency !== "GBP" || order.total_money?.amount !== amountMinor)) return null;
    if (order.tenders === undefined || (Array.isArray(order.tenders) && !order.tenders.length)) {
      return order.state === "COMPLETED" ? null : { state: "unpaid" as const, cancelled: order.state === "CANCELED", failed: false };
    }
    if (!Array.isArray(order.tenders) || order.tenders.length !== 1) return null;
    const id = order.tenders[0].payment_id ?? order.tenders[0].id;
    if (!validSquareId(id)) return null;
    const { payment } = await squareRequest("/payments/" + encodeURIComponent(id));
    if (payment?.id !== id || payment.order_id !== target.orderId || payment.location_id !== order.location_id) return null;
    if (payment.status === "COMPLETED" && amountMinor !== undefined && payment.amount_money?.currency === "GBP" &&
        payment.amount_money?.amount === amountMinor && (payment.refunded_money?.amount ?? 0) === 0 && order.state !== "CANCELED") {
      return { state: "paid" as const, paymentId: id, amountMinor };
    }
    if (payment.status !== "FAILED" && payment.status !== "CANCELED") return null;
    return { state: "unpaid" as const, cancelled: order.state === "CANCELED", failed: true };
  };

  const before = await read();
  if (!before || before.state === "paid") return before;
  if (before.cancelled) return { state: "released" as const };
  if (!before.failed && !canExpire) return null;

  await squareRequest("/online-checkout/payment-links/" + encodeURIComponent(target.linkId), { method: "DELETE" }).catch(() => null);
  const after = await read();
  if (after?.state === "paid") return after;
  return after?.cancelled ? { state: "released" as const } : null;
}

export async function closeUnpaidSquareHold(target: { orderId: string; linkId: string }, canExpire: boolean) {
  return (await reconcileSquareSandboxHold(target, canExpire))?.state === "released";
}

function signCheckout(body: string, sessionToken: string) {
  return createHmac("sha256", process.env.SQUARE_SANDBOX_ACCESS_TOKEN ?? "")
    .update(JSON.stringify(["zayvi-square-sandbox-v1", sessionToken, process.env.SQUARE_SANDBOX_LOCATION_ID, body]))
    .digest();
}

export function issueSquareCheckout(orderId: string, total: number, sessionToken: string, productQuote?: SquareQuote) {
  const expiry = Math.floor(Date.now() / 1000) + squareCheckoutMaxAge;
  const snapshot = productQuote?.productId ? Buffer.from(JSON.stringify(productQuote)).toString("base64url") : undefined;
  const body = [orderId, total, expiry, ...(snapshot ? [snapshot] : [])].join(".");
  return body + "." + signCheckout(body, sessionToken).toString("hex");
}

export async function verifySquareCheckout(
  cookie: string | undefined,
  sessionToken: string,
  returnedOrderId: unknown,
  { allowMissingOrderId = false, recordPayment }: {
    allowMissingOrderId?: boolean;
    recordPayment?: (payment: { squareOrderId: string; paymentId: string; amountMinor: number }, quote?: SquareQuote) => Promise<boolean>;
  } = {},
) {
  if (!squareSandboxConfigured()) return "unconfigured";
  if (!cookie || cookie.length > 2500) return "missing_checkout";
  const segments = cookie.split(".");
  const signature = segments.pop();
  const [orderId, amount, expiry, snapshot, extra] = segments;
  const missingOrderId = allowMissingOrderId && returnedOrderId === undefined;
  if (extra !== undefined || !validSquareId(orderId) || (!missingOrderId && orderId !== returnedOrderId) ||
      !/^[1-9]\d{0,11}$/.test(amount ?? "") ||
      !/^\d{1,12}$/.test(expiry ?? "") ||
      typeof signature !== "string" || !/^[a-f0-9]{64}$/.test(signature)) return "unavailable";
  if (Number(expiry) <= Math.floor(Date.now() / 1000)) return "expired_checkout";
  const expected = signCheckout(segments.join("."), sessionToken);
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) return "checkout_mismatch";

  const location = process.env.SQUARE_SANDBOX_LOCATION_ID;
  const { order } = await squareRequest("/orders/" + encodeURIComponent(orderId));
  if (order?.id !== orderId || order.location_id !== location ||
      order.total_money?.currency !== "GBP" || order.total_money?.amount !== Number(amount)) return "order_mismatch";
  if (!order.tenders?.length) return "pending";
  if (!Array.isArray(order.tenders) || order.tenders.length !== 1) return "unavailable";
  const paymentId = order.tenders[0].payment_id ?? order.tenders[0].id;
  if (!validSquareId(paymentId)) return "unavailable";
  const { payment } = await squareRequest("/payments/" + encodeURIComponent(paymentId));
  if (payment?.id !== paymentId || payment.order_id !== orderId || payment.location_id !== location ||
      payment.amount_money?.amount !== Number(amount) || payment.amount_money?.currency !== "GBP") return "payment_mismatch";
  if (payment.status === "COMPLETED") {
    if (payment.refunded_money?.amount) return "refunded";
    if (recordPayment) {
      const quote: SquareQuote | undefined = snapshot ? JSON.parse(Buffer.from(snapshot, "base64url").toString()) : undefined;
      const recorded = await recordPayment({ squareOrderId: orderId, paymentId, amountMinor: Number(amount) }, quote).catch(() => false);
      if (!recorded) return "paid_unrecorded";
    }
    return "paid";
  }
  if (payment.status === "APPROVED" || payment.status === "PENDING") return "pending";
  return "unavailable";
}

export async function readCompletedSquareSandboxPayment(paymentId: unknown) {
  if (!validSquareId(paymentId)) return null;
  const { payment } = await squareRequest("/payments/" + encodeURIComponent(paymentId));
  if (payment?.id !== paymentId || !validSquareId(payment.order_id) ||
      payment.location_id !== process.env.SQUARE_SANDBOX_LOCATION_ID ||
      payment.amount_money?.currency !== "GBP" ||
      !Number.isSafeInteger(payment.amount_money.amount) || payment.amount_money.amount <= 0) return null;
  if (payment.status !== "COMPLETED") throw new Error("Square completion is not visible yet.");
  const amountMinor = payment.amount_money.amount;
  const refundedMinor = payment.refunded_money?.amount ?? 0;
  if (!Number.isSafeInteger(refundedMinor) || refundedMinor < 0 || refundedMinor > amountMinor ||
      (refundedMinor > 0 && payment.refunded_money?.currency !== "GBP")) return null;
  const squareOrderId = payment.order_id;
  const { order } = await squareRequest("/orders/" + encodeURIComponent(squareOrderId));
  if (order?.id === squareOrderId && !order.tenders?.length) throw new Error("Square tender is not visible yet.");
  if (order?.id !== squareOrderId || order.location_id !== payment.location_id ||
      order.total_money?.currency !== "GBP" || order.total_money?.amount !== amountMinor ||
      !Array.isArray(order.tenders) || order.tenders.length !== 1 ||
      (order.tenders[0].payment_id ?? order.tenders[0].id) !== paymentId) return null;
  const refundId = Array.isArray(payment.refund_ids) && payment.refund_ids.length === 1 && validSquareId(payment.refund_ids[0])
    ? payment.refund_ids[0] as string : undefined;
  return { paymentId, squareOrderId, amountMinor, ...(refundedMinor ? { refundedMinor } : {}), ...(refundId ? { refundId } : {}) };
}

export async function refundSquareSandboxOrder(target: Extract<TestRefundTarget, { provider: "square" }>) {
  const { paymentId, squareOrderId, amountMinor, reference } = target;
  const readMatching = async () => {
    const verified = await readCompletedSquareSandboxPayment(paymentId);
    if (!verified || verified.squareOrderId !== squareOrderId || verified.amountMinor !== amountMinor) {
      throw new Error("Square payment did not match the Preview order.");
    }
    return verified;
  };
  let evidence = await readMatching();
  if (!evidence.refundedMinor) {
    await squareRequest("/refunds", {
      method: "POST",
      body: JSON.stringify({
        payment_id: paymentId, amount_money: { amount: amountMinor, currency: "GBP" },
        idempotency_key: "ret-" + reference, reason: "Zayvi Preview test return",
      }),
    });
    evidence = await readMatching();
  }
  if (evidence.refundedMinor !== amountMinor) return null;
  return { amountMinor: evidence.refundedMinor, refundId: evidence.refundId };
}
