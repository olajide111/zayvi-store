import { createHmac, timingSafeEqual } from "node:crypto";
import { merchantPreviewOrigin } from "./merchant-preview-connection";

export const squareSandboxWebhookUrl = merchantPreviewOrigin + "/api/payments/square/webhook";

export function validSquareWebhookSignature(body: Buffer, signature: string | null, key: string, notificationUrl = squareSandboxWebhookUrl) {
  if (!signature || !/^[A-Za-z0-9+/]{43}=$/.test(signature) || !key) return false;
  const supplied = Buffer.from(signature, "base64");
  const expected = createHmac("sha256", key).update(notificationUrl).update(body).digest();
  return timingSafeEqual(expected, supplied);
}

export function isSquareSandboxPaymentCandidate(
  event: { type?: unknown; data?: { object?: { payment?: {
    status?: unknown; location_id?: unknown; amount_money?: { currency?: unknown };
  } } } } | null,
  locationId: string | undefined,
) {
  const payment = event?.data?.object?.payment;
  return Boolean(locationId && event?.type === "payment.updated" &&
    payment?.status === "COMPLETED" && payment.location_id === locationId &&
    payment.amount_money?.currency === "GBP");
}
