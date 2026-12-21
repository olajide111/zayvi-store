import { parseMerchantCheckoutProduct } from "./merchant-first-product";
import { parseMerchantVariantSelection, parseMerchantVariantSku, type MerchantVariantSelection } from "./merchant-variants";

export const previewStockHoldMs = 3 * 60 * 1000;

export type PreviewVariantAvailability = "held" | "sold-out";
export type PreviewVariantStockTotals = { held: number; sold: number; available: number; expiredHold?: true; nextHoldExpiry?: number };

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
  squareQuote?: SquareStockQuote;
};

type SquarePaymentLink = NonNullable<PreviewStockHold["square"]>;
type SquareStockQuote = { productName: string; priceMinor: number; deliveryMinor: number; manualVariant: MerchantVariantSelection };

export type SquareStockCommand =
  | { action: "hold"; reference: string; productId: string; sku: string }
  | { action: "find-expired"; productId: string; sku: string }
  | { action: "attach"; reference: string; square: SquarePaymentLink; quote?: SquareStockQuote }
  | { action: "release"; reference: string; square: SquarePaymentLink };

export type SquareStockResult =
  | { state: "held"; expiresAt: number }
  | { state: "blocked"; existing?: { reference: string; square: SquarePaymentLink; canExpire: boolean } }
  | { state: "expired"; reference: string; square: SquarePaymentLink }
  | { state: "saved" | "unavailable" };

const asRecord = (value: unknown) => value && typeof value === "object" && !Array.isArray(value)
  ? value as Record<string, unknown> : null;

export function parseSquareStockQuote(value: unknown): SquareStockQuote | null {
  const row = asRecord(value);
  if (!row) return null;
  const { productName, priceMinor, deliveryMinor } = row;
  const manualVariant = parseMerchantVariantSelection(row.manualVariant);
  if (!manualVariant || typeof productName !== "string" || !productName.trim() || productName.length > 200 ||
      typeof priceMinor !== "number" || !Number.isSafeInteger(priceMinor) || priceMinor <= 0 ||
      typeof deliveryMinor !== "number" || !Number.isSafeInteger(deliveryMinor) || deliveryMinor < 0 ||
      !Number.isSafeInteger(priceMinor + deliveryMinor)) return null;
  return { productName, priceMinor, deliveryMinor, manualVariant };
}

export function parsePreviewVariantStockTotals(value: unknown, configured: number): PreviewVariantStockTotals | null {
  const row = asRecord(value);
  if (!row) return null;
  const { held, sold, available, nextHoldExpiry } = row;
  if (typeof held !== "number" || !Number.isSafeInteger(held) || held < 0 ||
      typeof sold !== "number" || !Number.isSafeInteger(sold) || sold < 0) return null;
  const totals = previewVariantStockTotals(configured, held, sold);
  if (available !== totals.available || (row.expiredHold !== undefined && (row.expiredHold !== true || held === 0))) return null;
  if (nextHoldExpiry !== undefined && (typeof nextHoldExpiry !== "number" || !Number.isSafeInteger(nextHoldExpiry) || nextHoldExpiry < 1 || held === 0)) return null;
  return { ...totals, ...(row.expiredHold ? { expiredHold: true } : {}), ...(nextHoldExpiry === undefined ? {} : { nextHoldExpiry }) };
}

export function parseSquareStockIds(value: unknown): SquarePaymentLink | null {
  const row = asRecord(value);
  const validId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,192}$/.test(id);
  return row && validId(row.orderId) && validId(row.linkId) ? { orderId: row.orderId, linkId: row.linkId } : null;
}

export function parseSquareStockCommand(value: unknown): SquareStockCommand | null {
  const row = asRecord(value);
  if (!row) return null;
  if (row.action === "hold" || row.action === "find-expired") {
    const productId = parseMerchantCheckoutProduct(row.productId);
    const sku = parseMerchantVariantSku(row.sku);
    if (!productId || !sku) return null;
    if (row.action === "find-expired") return { action: row.action, productId, sku };
    if (typeof row.reference === "string" && parseMerchantCheckoutProduct(row.reference)) {
      return { action: row.action, reference: row.reference, productId, sku };
    }
    return null;
  }
  const square = parseSquareStockIds(row.square);
  const reference = parseMerchantCheckoutProduct(row.reference);
  if (!square || !reference) return null;
  if (row.action === "release") return { action: row.action, reference, square };
  if (row.action === "attach") {
    const quote = row.quote === undefined ? undefined : parseSquareStockQuote(row.quote);
    return quote === null ? null : { action: row.action, reference, square, ...(quote ? { quote } : {}) };
  }
  return null;
}

export function parseSquareStockResult(value: unknown): SquareStockResult | null {
  const row = asRecord(value);
  if (!row) return null;
  if (row.state === "saved" || row.state === "unavailable") return { state: row.state };
  if (row.state === "held" && typeof row.expiresAt === "number" && Number.isSafeInteger(row.expiresAt)) {
    return { state: "held", expiresAt: row.expiresAt };
  }
  if (row.state === "expired") {
    const square = parseSquareStockIds(row.square);
    return square && typeof row.reference === "string" && parseMerchantCheckoutProduct(row.reference)
      ? { state: "expired", reference: row.reference, square } : null;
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
