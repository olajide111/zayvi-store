import type { RecoveredPreviewReceipt } from "./delivery";
import { createHmac, timingSafeEqual } from "node:crypto";
import { isMerchantPreviewRequest, merchantPreviewOrigin, squareSandboxConfigured } from "./merchant-preview-connection";

export const previewBuyerDraftCookie = "__Secure-zayvi-preview-draft";
export const previewBuyerDraftMaxAge = 2 * 60 * 60;
const orderIdPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

export function previewBuyerDraftKey(
  request: Request,
  env: Record<string, string | undefined> = process.env,
  market: "NG" | "GB" = "NG"
): Buffer | null {
  if (!isMerchantPreviewRequest(request, env) ||
      (request.method === "POST" && request.headers.get("origin") !== merchantPreviewOrigin)) return null;

  if (market === "GB") {
    const token = env.SQUARE_SANDBOX_ACCESS_TOKEN;
    if (!squareSandboxConfigured(env) || !token) return null;
    return createHmac("sha256", token).update("zayvi-square-buyer-draft-v1:" + env.SQUARE_SANDBOX_LOCATION_ID).digest();
  }

  const key = env.ZAYVI_PREVIEW_BUYER_HANDOFF_KEY;
  return key && /^[a-f0-9]{64}$/i.test(key) &&
    env.ZAYVI_PREVIEW_BUYER_HANDOFF_ENABLED === "true" && env.KREDAL_MODE === "test"
    ? Buffer.from(key, "hex")
    : null;
}

function signature(fields: string, key: Buffer): Buffer {
  return createHmac("sha256", key).update("zayvi-preview-buyer-draft:" + fields).digest();
}

export function signPreviewBuyerDraft(orderId: string, key: Buffer, now = Date.now()): string | null {
  if (!orderIdPattern.test(orderId)) return null;

  const expiresAt = Math.floor(now / 1000) + previewBuyerDraftMaxAge;
  const fields = orderId + "." + expiresAt;
  return fields + "." + signature(fields, key).toString("hex");
}

export function readPreviewBuyerDraft(token: string, key: Buffer, now = Date.now()): string | null {
  if (token.length > 113) return null;

  const [orderId, expiresAt, signed, extra] = token.split(".");
  if (
    extra !== undefined ||
    !orderIdPattern.test(orderId) ||
    !/^\d{1,11}$/.test(expiresAt ?? "") ||
    !/^[a-f0-9]{64}$/.test(signed ?? "")
  ) return null;

  const nowSeconds = Math.floor(now / 1000);
  const expires = Number(expiresAt);
  if (expires <= nowSeconds || expires > nowSeconds + previewBuyerDraftMaxAge) return null;

  const expected = signature(orderId + "." + expiresAt, key);
  return timingSafeEqual(expected, Buffer.from(signed, "hex")) ? orderId : null;
}

type ReceiptOrder = {
  orderNumber: string;
  orderStatus?: string;
  paymentStatus?: string;
  subtotal?: number;
  shippingTotal?: number;
  total?: number;
  deliveryAddress?: { countryCode?: string } | null;
  items?: { id: string; productName: string; quantity: number; selectedOptions?: { color?: string; size?: string } }[];
};

export function previewReceipt(order: ReceiptOrder, market: "GB" | "NG"): RecoveredPreviewReceipt | null {
  const { orderNumber, paymentStatus, subtotal, shippingTotal, total, items } = order;
  if (!orderNumber || !paymentStatus || subtotal === undefined || shippingTotal === undefined ||
      total === undefined || ![subtotal, shippingTotal, total].every(Number.isFinite) || !Array.isArray(items)) return null;

  const validDelivery = order.deliveryAddress?.countryCode === market && total > 0;
  const unpaidDraft = order.orderStatus === "draft" && paymentStatus === "unpaid";
  const pendingNigeriaPayment = order.orderStatus === "pending_payment" && paymentStatus === "pending";
  return {
    orderNumber, paymentStatus, subtotal, shippingTotal, total,
    currency: market === "GB" ? "GBP" : "NGN",
    buyerSquareCheckout: validDelivery && unpaidDraft && market === "GB",
    buyerTestCheckout: validDelivery && market === "NG" && (unpaidDraft || pendingNigeriaPayment),
    items: items.map(({ id, productName, quantity, selectedOptions }) => ({
      id, name: productName, qty: quantity,
      selectedColor: selectedOptions?.color, selectedSize: selectedOptions?.size,
    })),
  };
}
