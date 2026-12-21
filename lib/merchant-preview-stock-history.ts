import { parseMerchantCheckoutProduct } from "./merchant-first-product";
import { parseMerchantVariantSku } from "./merchant-variants";

export const previewStockReleaseHistoryLimit = 12;
export const previewStockReleaseReasons = {
  cancelled: "Checkout cancelled",
  expired: "Payment expired",
  failed: "Payment failed",
  checkout_not_opened: "Checkout link never issued",
} as const;

export type PreviewStockReleaseReason = keyof typeof previewStockReleaseReasons;
export type PreviewStockReleaseEntry = {
  id: string;
  sku: string;
  provider: "square" | "kredal";
  reason: PreviewStockReleaseReason;
  recordedAt: string;
};

export function parsePreviewStockReleaseReason(value: unknown): value is PreviewStockReleaseReason {
  return typeof value === "string" && Object.hasOwn(previewStockReleaseReasons, value);
}

export function parsePreviewStockReleaseHistory(value: unknown): PreviewStockReleaseEntry[] | null {
  if (!Array.isArray(value) || value.length > previewStockReleaseHistoryLimit) return null;

  const entries: PreviewStockReleaseEntry[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") return null;
    const { id: rawId, sku: rawSku, provider, reason, recordedAt } = entry as Record<string, unknown>;
    const id = parseMerchantCheckoutProduct(rawId);
    const sku = parseMerchantVariantSku(rawSku);
    if (!id || !sku || (provider !== "square" && provider !== "kredal") || !parsePreviewStockReleaseReason(reason) ||
        typeof recordedAt !== "string" || !Number.isFinite(Date.parse(recordedAt))) return null;
    entries.push({ id, sku, provider, reason, recordedAt });
  }
  return entries;
}
