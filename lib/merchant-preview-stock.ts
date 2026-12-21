import { parseMerchantCheckoutProduct } from "./merchant-first-product";
import { parseMerchantVariantSku } from "./merchant-variants";

export const previewStockHoldMs = 3 * 60 * 1000;

export type PreviewVariantAvailability = "held" | "sold-out";
export type PreviewVariantStockTotals = { held: number; sold: number; available: number };

export function previewVariantStockTotals(configured: number, held: number, sold: number): PreviewVariantStockTotals {
  return { held, sold, available: Math.max(0, configured - held - sold) };
}

export type PreviewStockHold = {
  reference: string;
  productId: string;
  sku: string;
  market: "GB" | "NG";
  expiresAt: number;
  square?: { orderId: string; linkId: string };
};

type SquarePaymentLink = NonNullable<PreviewStockHold["square"]>;

export type SquareStockCommand =
  | { action: "hold"; reference: string; productId: string; sku: string }
  | { action: "attach" | "release"; reference: string; square: SquarePaymentLink };

export type SquareStockResult =
  | { state: "held"; expiresAt: number }
  | { state: "blocked"; existing?: { reference: string; square: SquarePaymentLink; canExpire: boolean } }
  | { state: "saved" | "unavailable" };

const asRecord = (value: unknown) => value && typeof value === "object" && !Array.isArray(value)
  ? value as Record<string, unknown> : null;

export function parsePreviewVariantStockTotals(value: unknown, configured: number): PreviewVariantStockTotals | null {
  const row = asRecord(value);
  if (!row) return null;
  const { held, sold, available } = row;
  if (typeof held !== "number" || !Number.isSafeInteger(held) || held < 0 ||
      typeof sold !== "number" || !Number.isSafeInteger(sold) || sold < 0) return null;
  const totals = previewVariantStockTotals(configured, held, sold);
  return available === totals.available ? totals : null;
}

export function parseSquareStockIds(value: unknown): SquarePaymentLink | null {
  const row = asRecord(value);
  const validId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,192}$/.test(id);
  return row && validId(row.orderId) && validId(row.linkId) ? { orderId: row.orderId, linkId: row.linkId } : null;
}

export function parseSquareStockCommand(value: unknown): SquareStockCommand | null {
  const row = asRecord(value);
  if (!row || typeof row.reference !== "string" || !parseMerchantCheckoutProduct(row.reference)) return null;
  if (row.action === "hold" && typeof row.productId === "string" && parseMerchantCheckoutProduct(row.productId) &&
      typeof row.sku === "string" && parseMerchantVariantSku(row.sku)) {
    return { action: "hold", reference: row.reference, productId: row.productId, sku: row.sku };
  }
  const square = parseSquareStockIds(row.square);
  if ((row.action === "attach" || row.action === "release") && square) return { action: row.action, reference: row.reference, square };
  return null;
}

export function parseSquareStockResult(value: unknown): SquareStockResult | null {
  const row = asRecord(value);
  if (!row) return null;
  if (row.state === "saved" || row.state === "unavailable") return { state: row.state };
  if (row.state === "held" && typeof row.expiresAt === "number" && Number.isSafeInteger(row.expiresAt)) {
    return { state: "held", expiresAt: row.expiresAt };
  }
  if (row.state === "blocked") {
    const existing = asRecord(row.existing);
    const square = parseSquareStockIds(existing?.square);
    return { state: "blocked", ...(existing && typeof existing.reference === "string" &&
      parseMerchantCheckoutProduct(existing.reference) && square && typeof existing.canExpire === "boolean"
      ? { existing: { reference: existing.reference, square, canExpire: existing.canExpire } } : {}) };
  }
  return null;
}
