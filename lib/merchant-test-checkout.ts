import { parseMerchantVariantSelection, type MerchantVariantSelection } from "./merchant-variants";
import { parseMerchantCheckoutProduct } from "./merchant-first-product";

export type TestCheckoutQuote = {
  product: string;
  area: string;
  priceMinor: number;
  deliveryMinor: number;
  variant?: MerchantVariantSelection;
};

export type TestCheckoutPayment = {
  reference: string;
  paymentId: string;
  checkoutUrl: string | null;
  status: "pending" | "paid" | "failed" | "cancelled" | "expired" | "refunded" | "partially_refunded";
};

export type TestCheckoutOrder = {
  productId?: string;
  payeeVerified?: true;
  marketplace?: true;
  stockHeldUntil?: number;
  quote: TestCheckoutQuote;
  reference: string;
  connectionId: string;
  payment: TestCheckoutPayment | null;
};

export type TestCheckout = {
  stock?: "held" | "unavailable";
  quote: TestCheckoutQuote | null;
  order: TestCheckoutOrder | null;
};

const statuses = ["pending", "paid", "failed", "cancelled", "expired", "refunded", "partially_refunded"] as const;
const referencePattern = /^zayvi-test-[a-f0-9-]{36}$/;
const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

export function checkoutUrlIsValid(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      ["kredal.africa", "pay.kredal.africa", "app.kredal.africa"].includes(url.hostname);
  } catch {
    return false;
  }
}

export function parseTestCheckoutPayment(value: unknown): TestCheckoutPayment | null {
  if (!record(value)) return null;
  const { reference, paymentId, checkoutUrl, status } = value;
  if (typeof reference !== "string" || !referencePattern.test(reference) ||
      typeof paymentId !== "string" || !/^[A-Za-z0-9._:-]{1,180}$/.test(paymentId) ||
      !statuses.some(option => option === status) ||
      (checkoutUrl !== null && (status !== "pending" || !checkoutUrlIsValid(checkoutUrl)))) return null;
  return { reference, paymentId, checkoutUrl, status: status as TestCheckoutPayment["status"] };
}

function parseQuote(value: unknown): TestCheckoutQuote | null {
  if (!record(value)) return null;
  const { product, area, priceMinor, deliveryMinor } = value;
  const variant = value.variant === undefined ? undefined : parseMerchantVariantSelection(value.variant);
  if (variant === null || typeof product !== "string" || !product || product.length > 120 ||
      typeof area !== "string" || !area || area.length > 120 ||
      typeof priceMinor !== "number" || !Number.isSafeInteger(priceMinor) || priceMinor <= 0 ||
      typeof deliveryMinor !== "number" || !Number.isSafeInteger(deliveryMinor) || deliveryMinor < 0 ||
      !Number.isSafeInteger(priceMinor + deliveryMinor)) return null;
  return { product, area, priceMinor, deliveryMinor, ...(variant ? { variant } : {}) };
}

export function parseTestCheckoutOrder(value: unknown): TestCheckoutOrder | null {
  if (!record(value)) return null;
  const { reference, connectionId, productId, payeeVerified, marketplace, stockHeldUntil } = value;
  const quote = parseQuote(value.quote);
  const payment = value.payment === null ? null : parseTestCheckoutPayment(value.payment);
  if (!quote || typeof reference !== "string" || !referencePattern.test(reference) ||
      typeof connectionId !== "string" || !/^kc_[A-Za-z0-9._:-]{1,180}$/.test(connectionId) ||
      (stockHeldUntil !== undefined && (typeof stockHeldUntil !== "number" || !Number.isSafeInteger(stockHeldUntil) || stockHeldUntil <= 0 || !productId || !quote.variant)) ||
      (marketplace !== undefined && marketplace !== true) ||
      (payeeVerified !== undefined && payeeVerified !== true) ||
      (productId !== undefined && !parseMerchantCheckoutProduct(productId)) ||
      (value.payment !== null && payment?.reference !== reference)) return null;
  return { quote, reference, connectionId, payment, ...(payeeVerified === true ? { payeeVerified } : {}),
    ...(marketplace === true ? { marketplace } : {}), ...(typeof stockHeldUntil === "number" ? { stockHeldUntil } : {}), ...(typeof productId === "string" ? { productId } : {}) };
}

export function parseTestCheckout(value: unknown): TestCheckout | null {
  if (!record(value)) return null;
  const quote = parseQuote(value.quote);
  const order = parseTestCheckoutOrder(value.order);
  if ((!quote && value.quote !== null) || (!order && value.order !== null)) return null;
  if (value.stock !== undefined && value.stock !== "held" && value.stock !== "unavailable") return null;
  return { quote, order, ...(value.stock ? { stock: value.stock } : {}) };
}
