import { CJ_API_BASE, callCj, CjError, getCjAccessToken, type FetchLike } from "@/lib/discovery/live/cj";

/**
 * Read-only look at one CJ order: its status and tracking. Nothing is created, paid
 * or changed at CJ. The API key and token are never returned or logged.
 *
 * CJ docs read on 5 December 2026:
 *   https://developers.cjdropshipping.com/en/api/api2/api/shopping.html  (1.7 Query Order, GET shopping/order/getOrderDetail)
 */

const STATUS_LABEL: Record<string, string> = {
  CREATED: "Created at CJ, waiting to be confirmed",
  IN_CART: "In the CJ cart, waiting to be confirmed",
  UNPAID: "Confirmed at CJ but not paid yet",
  UNSHIPPED: "Paid, waiting to be sent",
  SHIPPED: "Shipped, on its way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled at CJ",
};
const SUB_LABEL: Record<string, string> = {
  PENDING: "Paid, waiting for CJ to process it",
  PROCESSING: "Paid, CJ is preparing it for shipment",
};

export type CjOrderStatus = {
  orderId: string;
  /** CJ's own status word, upper case, e.g. SHIPPED. */
  status: string;
  statusLabel: string;
  trackingNumber: string | null;
  carrier: string | null;
  trackingUrl: string | null;
  /** True when CJ has shipped it and gave a tracking number, so it can go into the dispatch form. */
  readyToRecord: boolean;
};

/** CJ order ids are digits, or a custom id the owner set. Keep it to a short, plain id. */
export function cleanCjOrderId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  // Drop control characters and angle brackets so the value is safe to show and to store.
  const plain = value.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
  return plain ? plain.slice(0, max) : null;
}

function safeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString().slice(0, 500);
  } catch {
    return null;
  }
}

export function parseCjOrderDetail(body: Record<string, unknown>, requestedId: string): CjOrderStatus | null {
  const data = body.data && typeof body.data === "object" ? (body.data as Record<string, unknown>) : null;
  if (!data) return null;

  const rawStatus = typeof data.orderStatus === "string" ? data.orderStatus.trim().toUpperCase() : "";
  if (!/^[A-Z_]{1,30}$/.test(rawStatus)) return null;
  const sub = typeof data.subStatus === "string" ? data.subStatus.trim().toUpperCase() : "";

  const trackingNumber = text(data.trackNumber, 180);
  const carrier = text(data.logisticName, 120);
  const statusLabel =
    rawStatus === "UNSHIPPED" && SUB_LABEL[sub] ? SUB_LABEL[sub] : STATUS_LABEL[rawStatus] ?? `CJ status: ${rawStatus}`;

  const orderId = text(data.orderId, 64) ?? text(data.cjOrderId, 64) ?? requestedId;
  return {
    orderId,
    status: rawStatus,
    statusLabel,
    trackingNumber,
    carrier,
    trackingUrl: safeUrl(data.trackingUrl),
    readyToRecord: (rawStatus === "SHIPPED" || rawStatus === "DELIVERED") && Boolean(trackingNumber),
  };
}

export type CjTrackingObservation = { status: "SHIPPED" | "DELIVERED"; observedAt: string; carrier: string | null; trackingNumber: string };

/**
 * What the commerce API may store as a verified CJ shipment: only SHIPPED or DELIVERED with a tracking
 * number. Built on the server from CJ's own answer, never from anything the browser sends.
 */
export function trackingObservation(status: CjOrderStatus, now: Date = new Date()): CjTrackingObservation | null {
  if ((status.status !== "SHIPPED" && status.status !== "DELIVERED") || !status.trackingNumber) return null;
  return { status: status.status, observedAt: now.toISOString(), carrier: status.carrier, trackingNumber: status.trackingNumber };
}

const pauseOneSecond = () => new Promise<void>((resolve) => setTimeout(resolve, 1100));

export async function getCjOrderStatus(
  apiKey: string,
  orderId: string,
  fetchImpl: FetchLike,
  /** CJ allows one call per second. Tests pass a no-op. */
  wait: () => Promise<void> = pauseOneSecond,
): Promise<CjOrderStatus> {
  const token = await getCjAccessToken(apiKey, fetchImpl);
  await wait();
  const body = await callCj(fetchImpl, `${CJ_API_BASE}/shopping/order/getOrderDetail?orderId=${encodeURIComponent(orderId)}`, {
    method: "GET",
    headers: { "CJ-Access-Token": token },
  });
  const parsed = parseCjOrderDetail(body, orderId);
  if (!parsed) throw new CjError("CJ Dropshipping did not find that order. Check the CJ order number.", 404);
  return parsed;
}
