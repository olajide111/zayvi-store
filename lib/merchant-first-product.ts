import { BUSINESS_TYPES } from "./theme-studio";
import { INITIAL_MARKETS } from "./commerce-intelligence";

export const merchantFulfilmentOptions = {
  own_stock: "I hold my own stock",
  supplier_fulfilled: "My suppliers fulfil orders",
  hybrid: "Both",
} as const;

export type MerchantFirstProduct = {
  name: string;
  industry: (typeof BUSINESS_TYPES)[number];
  market: keyof typeof INITIAL_MARKETS;
  fulfilment: keyof typeof merchantFulfilmentOptions;
  category?: string;
  price: string;
  description: string;
  supplier?: MerchantSupplierSource;
};

export type MerchantSupplierSource = {
  url: string;
  variant: string;
  itemCost: string;
  shipping: string;
};

export function parseSupplierSource(value: unknown): MerchantSupplierSource | null {
  if (!value || typeof value !== "object") return null;
  const { url, variant, itemCost, shipping } = value as Record<string, unknown>;
  const money = (amount: unknown) => typeof amount === "string" && /^\d{1,8}(?:\.\d{1,2})?$/.test(amount);
  if (typeof url !== "string" || url.length > 500 || /\s/.test(url) ||
      typeof variant !== "string" || variant.length > 120 || /\p{Cc}/u.test(variant) ||
      !money(itemCost) || !money(shipping)) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return null;
    return { url: parsed.href, variant: variant.trim(), itemCost: Number(itemCost).toFixed(2), shipping: Number(shipping).toFixed(2) };
  } catch {
    return null;
  }
}

export function parseMerchantCategory(value: unknown): string | null {
  return typeof value === "string" && value.length <= 64 && !/\p{Cc}/u.test(value) ? value.trim() : null;
}

export function parseMerchantFirstProduct(value: unknown): MerchantFirstProduct | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { name, industry, market, fulfilment, price, description, category, supplier } = value as Record<string, unknown>;
  const cleanName = typeof name === "string" ? name.trim() : "";
  if (!cleanName || cleanName.length > 120 || /\p{Cc}/u.test(cleanName) ||
      typeof industry !== "string" || !BUSINESS_TYPES.some(option => option === industry) ||
      typeof market !== "string" || !Object.hasOwn(INITIAL_MARKETS, market) ||
      typeof fulfilment !== "string" || !Object.hasOwn(merchantFulfilmentOptions, fulfilment) ||
      typeof price !== "string" || !/^\d{1,8}(?:\.\d{1,2})?$/.test(price) || Number(price) <= 0 ||
      typeof description !== "string" || description.length > 1000 || description.includes("\0")) return null;
  const customCategory = parseMerchantCategory(category ?? "");
  if (customCategory === null) return null;
  const source = supplier === undefined || supplier === null ? undefined : parseSupplierSource(supplier);
  if (source === null) return null;
  return { ...(source ? { supplier: source } : {}), ...(customCategory ? { category: customCategory } : {}), name: cleanName, industry, market, fulfilment, price: Number(price).toFixed(2), description: description.trim() } as MerchantFirstProduct;
}

export function parseMerchantCheckoutProduct(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value) ? value : null;
}
