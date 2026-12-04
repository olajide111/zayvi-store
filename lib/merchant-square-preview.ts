import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { merchantPreviewOrigin, squareSandboxConfigured } from "./merchant-preview-connection";
import { buildMerchantSquareQuote, parseMerchantCheckoutProduct } from "./merchant-square-quote";
import type { getMerchantPreviewSession } from "@/app/platform/app/merchant-session";

export { squareSandboxConfigured } from "./merchant-preview-connection";

type SquareQuote = Omit<NonNullable<ReturnType<typeof buildMerchantSquareQuote>>, "productId"> & { productId?: string };
type MerchantSession = NonNullable<Awaited<ReturnType<typeof getMerchantPreviewSession>>>;

export async function readSquareQuote(session: MerchantSession, token: string, productId?: string): Promise<SquareQuote | null> {
  if (productId !== undefined && !parseMerchantCheckoutProduct(productId)) return null;
  const [product, delivery, store] = await Promise.all([
    productId === undefined
      ? session.runtime.firstProduct.read(token)
      : session.runtime.firstProduct.list(token).then(items => items.find(item => item.id === productId)),
    session.runtime.delivery.read(token, "GB"),
    session.runtime.readStore(token),
  ]);
  return store ? buildMerchantSquareQuote(store.id, product, delivery, productId) : null;
}

export async function readSquareSampleQuote(session: MerchantSession, token: string): Promise<SquareQuote | null> {
  const store = await session.runtime.readStore(token);
  if (!store) return null;
  return { storeId: store.id, product: "Sample UK product", productId: undefined, area: "United Kingdom", price: 1000,
    shipping: 395, total: 1395, revision: "square-sandbox-sample-v1" };
}

export function squareQuoteFingerprint(quote: SquareQuote) {
  return createHash("sha256").update(JSON.stringify(quote)).digest("hex");
}

export async function createSquareSandboxLink(quote: SquareQuote, attemptId: string, sample: boolean, buyerOrderNumber?: string) {
  if (!squareSandboxConfigured()) throw new Error("Square sandbox unavailable.");
  const key = createHash("sha256").update(attemptId + ":" + squareQuoteFingerprint(quote)).digest("hex").slice(0, 40);
  const callback = new URL("/platform/app/workspace/checkout?squareReturned=1", merchantPreviewOrigin);
  if (sample || quote.productId) callback.searchParams.set("market", "GB");
  if (quote.productId) callback.searchParams.set("product", quote.productId);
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
  return { url: url.href, orderId };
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

export async function readSquareSandboxRefund(reference: string) {
  if (!/^[A-Za-z0-9_-]{1,255}$/.test(reference)) return null;
  const { refund } = await squareRequest("/refunds/" + encodeURIComponent(reference));
  if (refund?.id !== reference || refund.status !== "COMPLETED" || refund.unlinked === true ||
      refund.location_id !== process.env.SQUARE_SANDBOX_LOCATION_ID || !validSquareId(refund.payment_id) ||
      refund.amount_money?.currency !== "GBP" || !Number.isSafeInteger(refund.amount_money.amount) ||
      refund.amount_money.amount <= 0) return null;

  return { reference, paymentId: refund.payment_id, currency: "GBP", amountMinor: refund.amount_money.amount };
}

function validSquareId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,192}$/.test(value);
}

function signCheckout(body: string, sessionToken: string) {
  return createHmac("sha256", process.env.SQUARE_SANDBOX_ACCESS_TOKEN ?? "")
    .update(JSON.stringify(["zayvi-square-sandbox-v1", sessionToken, process.env.SQUARE_SANDBOX_LOCATION_ID, body]))
    .digest();
}

export function issueSquareCheckout(orderId: string, total: number, sessionToken: string) {
  const expiry = Math.floor(Date.now() / 1000) + squareCheckoutMaxAge;
  const body = `${orderId}.${total}.${expiry}`;
  return body + "." + signCheckout(body, sessionToken).toString("hex");
}

export async function verifySquareCheckout(
  cookie: string | undefined,
  sessionToken: string,
  returnedOrderId: unknown,
  { allowMissingOrderId = false, recordPayment }: {
    allowMissingOrderId?: boolean;
    recordPayment?: (payment: { squareOrderId: string; paymentId: string; amountMinor: number }) => Promise<boolean>;
  } = {},
) {
  if (!squareSandboxConfigured()) return "unconfigured";
  if (!cookie || cookie.length > 300) return "missing_checkout";
  const [orderId, amount, expiry, signature, extra] = cookie.split(".");
  const missingOrderId = allowMissingOrderId && returnedOrderId === undefined;
  if (extra !== undefined || !validSquareId(orderId) || (!missingOrderId && orderId !== returnedOrderId) ||
      !/^[1-9]\d{0,11}$/.test(amount ?? "") ||
      !/^\d{1,12}$/.test(expiry ?? "") ||
      !/^[a-f0-9]{64}$/.test(signature ?? "")) return "unavailable";
  if (Number(expiry) <= Math.floor(Date.now() / 1000)) return "expired_checkout";
  const expected = signCheckout(`${orderId}.${amount}.${expiry}`, sessionToken);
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
      const recorded = await recordPayment({ squareOrderId: orderId, paymentId, amountMinor: Number(amount) }).catch(() => false);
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
      payment.refunded_money?.amount ||
      payment.amount_money?.currency !== "GBP" ||
      !Number.isSafeInteger(payment.amount_money.amount) || payment.amount_money.amount <= 0) return null;
  if (payment.status !== "COMPLETED") throw new Error("Square completion is not visible yet.");
  const amountMinor = payment.amount_money.amount;
  const squareOrderId = payment.order_id;
  const { order } = await squareRequest("/orders/" + encodeURIComponent(squareOrderId));
  if (order?.id === squareOrderId && !order.tenders?.length) throw new Error("Square tender is not visible yet.");
  if (order?.id !== squareOrderId || order.location_id !== payment.location_id ||
      order.total_money?.currency !== "GBP" || order.total_money?.amount !== amountMinor ||
      !Array.isArray(order.tenders) || order.tenders.length !== 1 ||
      (order.tenders[0].payment_id ?? order.tenders[0].id) !== paymentId) return null;
  return { paymentId, squareOrderId, amountMinor };
}
