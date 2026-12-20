import { parseProductVideoLink } from "./product-video";
import { BUSINESS_TYPES } from "./theme-studio";
import { parseMerchantVariants, type MerchantVariant } from "./merchant-variants";
import { INITIAL_MARKETS } from "./commerce-intelligence";

export const merchantFulfilmentOptions = {
  own_stock: "I hold my own stock",
  supplier_fulfilled: "My suppliers fulfil orders",
  hybrid: "Both",
} as const;

export const merchantSalesChannels = {
  storefront: "Own storefront",
  marketplace: "Zayvi Marketplace",
  both: "Both",
} as const;

export type MerchantSalesChannel = keyof typeof merchantSalesChannels;

export function parseMerchantSalesChannel(value: unknown): MerchantSalesChannel | null {
  return typeof value === "string" && Object.hasOwn(merchantSalesChannels, value) ? value as MerchantSalesChannel : null;
}

export function isOnMerchantSalesChannel(choice: MerchantSalesChannel | undefined, channel: Exclude<MerchantSalesChannel, "both">) {
  return choice === "both" || (choice ?? "storefront") === channel;
}

export type MerchantFirstProduct = {
  salesChannel?: MerchantSalesChannel;
  variants?: MerchantVariant[];
  name: string;
  industry: (typeof BUSINESS_TYPES)[number];
  market: keyof typeof INITIAL_MARKETS;
  fulfilment: keyof typeof merchantFulfilmentOptions;
  category?: string;
  price: string;
  description: string;
  supplier?: MerchantSupplierSource;
  videoUrl?: string;
  brand?: string;
};

export const supplierPlatforms = {
  amazon: "Amazon",
  tiktok: "TikTok Shop",
  cj: "CJdropshipping",
  ebay: "eBay",
  aliexpress: "AliExpress",
  etsy: "Etsy",
  direct: "Supplier website",
  unknown: "Unknown",
} as const;

export type SupplierPlatform = keyof typeof supplierPlatforms;

export function detectSupplierPlatform(value: string): SupplierPlatform {
  try {
    const { hostname } = new URL(value);
    const matches = (...domains: string[]) => domains.some(domain => hostname === domain || hostname.endsWith("." + domain));
    if (matches("amazon.co.uk", "amazon.com", "amazon.de", "amazon.fr", "amazon.it", "amazon.es", "amazon.ca", "amazon.com.au", "amzn.to")) return "amazon";
    if (matches("tiktok.com", "tiktokshop.com")) return "tiktok";
    if (matches("cjdropshipping.com")) return "cj";
    if (matches("ebay.co.uk", "ebay.com", "ebay.de")) return "ebay";
    if (matches("aliexpress.com", "aliexpress.us")) return "aliexpress";
    if (matches("etsy.com")) return "etsy";
  } catch {
    // A link that cannot be read has no platform suggestion.
  }
  return "unknown";
}

export type MerchantSupplierSource = {
  company?: string;
  platform?: SupplierPlatform;
  url: string;
  variant: string;
  itemCost: string;
  shipping: string;
};

export function parseSupplierSource(value: unknown): MerchantSupplierSource | null {
  if (!value || typeof value !== "object") return null;
  const { url, variant, itemCost, shipping, company, platform } = value as Record<string, unknown>;
  const money = (amount: unknown) => typeof amount === "string" && /^\d{1,8}(?:\.\d{1,2})?$/.test(amount);
  if (typeof url !== "string" || url.length > 500 || /\s/.test(url) ||
      typeof variant !== "string" || variant.length > 120 || /\p{Cc}/u.test(variant) ||
      (company !== undefined && (typeof company !== "string" || company.length > 120 || /\p{Cc}/u.test(company))) ||
      (platform !== undefined && (typeof platform !== "string" || !Object.hasOwn(supplierPlatforms, platform))) ||
      !money(itemCost) || !money(shipping)) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return null;
    return { company: typeof company === "string" ? company.trim() : "", platform: (platform as SupplierPlatform | undefined) ?? detectSupplierPlatform(url), url: parsed.href, variant: variant.trim(), itemCost: Number(itemCost).toFixed(2), shipping: Number(shipping).toFixed(2) };
  } catch {
    return null;
  }
}

export function parseMerchantBrand(value: unknown): string | null {
  return typeof value === "string" && value.length <= 80 && !/\p{Cc}/u.test(value) ? value.trim() : null;
}

export function parseMerchantCategory(value: unknown): string | null {
  return typeof value === "string" && value.length <= 64 && !/\p{Cc}/u.test(value) ? value.trim() : null;
}

export function parseMerchantFirstProduct(value: unknown): MerchantFirstProduct | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { name, industry, market, fulfilment, price, description, category, supplier, videoUrl, brand, salesChannel, variants } = value as Record<string, unknown>;
  const cleanName = typeof name === "string" ? name.trim() : "";
  if (!cleanName || cleanName.length > 120 || /\p{Cc}/u.test(cleanName) ||
      typeof industry !== "string" || !BUSINESS_TYPES.some(option => option === industry) ||
      typeof market !== "string" || !Object.hasOwn(INITIAL_MARKETS, market) ||
      typeof fulfilment !== "string" || !Object.hasOwn(merchantFulfilmentOptions, fulfilment) ||
      typeof price !== "string" || !/^\d{1,8}(?:\.\d{1,2})?$/.test(price) || Number(price) <= 0 ||
      typeof description !== "string" || description.length > 1000 || description.includes("\0")) return null;
  const sizes = variants == null ? undefined : parseMerchantVariants(variants);
  if (sizes === null) return null;
  const channel = salesChannel == null ? undefined : parseMerchantSalesChannel(salesChannel);
  if (channel === null) return null;
  const cleanBrand = brand === undefined || brand === null ? "" : parseMerchantBrand(brand);
  if (cleanBrand === null) return null;
  const customCategory = parseMerchantCategory(category ?? "");
  if (customCategory === null) return null;
  const source = supplier === undefined || supplier === null ? undefined : parseSupplierSource(supplier);
  if (source === null) return null;
  const video = videoUrl === undefined || videoUrl === null || videoUrl === "" ? undefined : parseProductVideoLink(videoUrl);
  if (video === null) return null;
  return { ...(sizes?.length ? { variants: sizes } : {}), ...(channel ? { salesChannel: channel } : {}), ...(cleanBrand ? { brand: cleanBrand } : {}), ...(video ? { videoUrl: video } : {}), ...(source ? { supplier: source } : {}), ...(customCategory ? { category: customCategory } : {}), name: cleanName, industry, market, fulfilment, price: Number(price).toFixed(2), description: description.trim() } as MerchantFirstProduct;
}

export function parseMerchantCheckoutProduct(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value) ? value : null;
}
