/**
 * CJ Dropshipping connector (server-side only).
 *
 * Reads products from CJ's documented product-list endpoint and turns each one
 * into a supplier-feed item for the existing review queue. Nothing here
 * publishes a product: the backend stores every item as "pending review" and a
 * person still approves it with their own customer price.
 *
 * CJ prices are in US dollars. The backend only accepts a verified supplier's
 * own currency (GBP for the UK, NGN for Nigeria), so every price is converted
 * with an exchange rate the owner types in. The rate is kept on each item.
 *
 * Docs read on 4 December 2026:
 *   https://developers.cjdropshipping.com/en/api/api2/api/auth.html
 *   https://developers.cjdropshipping.com/en/api/api2/api/product.html
 *
 * The API key and tokens are never returned, logged or put in an error.
 */

export const CJ_API_BASE = "https://developers.cjdropshipping.com/api2.0/v1";
export const CJ_MAX_PAGE_SIZE = 100;
export const CJ_LICENCE_NOTE = "CJ Dropshipping API, internal use";

export type FetchLike = (url: string, init?: {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
}) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export type CjProduct = {
  id?: unknown;
  nameEn?: unknown;
  sku?: unknown;
  bigImage?: unknown;
  sellPrice?: unknown;
  nowPrice?: unknown;
  categoryId?: unknown;
  oneCategoryName?: unknown;
  twoCategoryName?: unknown;
  threeCategoryName?: unknown;
  listedNum?: unknown;
  warehouseInventoryNum?: unknown;
  totalVerifiedInventory?: unknown;
  deliveryCycle?: unknown;
  description?: unknown;
  supplierName?: unknown;
  [key: string]: unknown;
};

export type CjSearchParams = {
  keyword?: string;
  page?: number;
  size?: number;
  /** e.g. "GB": only products CJ holds in stock in that country. */
  countryCode?: string;
  /** CJ's own "trending" flag (productFlag 0). */
  trendingOnly?: boolean;
  /** CJ orderBy=1: products listed by the most sellers first. */
  mostListedFirst?: boolean;
};

export type CjSearchResult = { products: CjProduct[]; totalRecords: number };

export type FeedItem = {
  externalProductId: string;
  supplierSku: string | null;
  name: string;
  category: string;
  description: string | null;
  imageUrl: string | null;
  currency: "GBP" | "NGN";
  unitCost: number | null;
  minimumOrderQuantity: number;
  leadTimeDays: number | null;
  stockStatus: "unknown" | "in_stock" | "out_of_stock";
  externalStockQuantity: number | null;
  source: "cj-dropshipping";
  originalCurrency: "USD";
  originalUnitCost: number | null;
  fxRate: number;
  fxRateNote: string;
};

export type MappedItem = { item: FeedItem | null; problems: string[]; name: string };

export class CjError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = "CjError";
    this.statusCode = statusCode;
  }
}

/** Numbers in a CJ price or day field. CJ sometimes sends a range like "1.5 -- 3.2" or "5-8". */
function numbersIn(value: unknown): number[] {
  if (typeof value === "number") return Number.isFinite(value) ? [value] : [];
  if (typeof value !== "string") return [];
  return (value.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter(Number.isFinite);
}

/** The higher end of a range, so a cost is never understated. */
export function highest(value: unknown): number | null {
  const all = numbersIn(value);
  return all.length ? Math.max(...all) : null;
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  // Strip tags, then turn the common entities back into characters (CJ sends "Leak&amp;Anti-scald").
  // &amp; is decoded last so "&amp;lt;" cannot turn into "<".
  const plain = value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return plain ? plain.slice(0, max) : null;
}

function round(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

export function cjProductToFeedItem(
  product: CjProduct,
  options: { currency: "GBP" | "NGN"; usdRate: number; rateNote: string },
): MappedItem {
  const id = typeof product.id === "string" || typeof product.id === "number" ? String(product.id).trim() : "";
  const name = typeof product.nameEn === "string" ? product.nameEn.replace(/\s+/g, " ").trim() : "";
  const problems: string[] = [];
  if (!id) problems.push("CJ did not send a product id.");
  if (!name) problems.push("CJ did not send a product name.");

  const usd = highest(product.sellPrice) ?? highest(product.nowPrice);
  if (usd === null) problems.push("CJ did not send a price.");

  const stockNumber = highest(product.warehouseInventoryNum);
  const stockStatus = stockNumber === null ? "unknown" : stockNumber > 0 ? "in_stock" : "out_of_stock";

  const category =
    [product.twoCategoryName, product.oneCategoryName, product.threeCategoryName].find(
      (value): value is string => typeof value === "string" && value.trim() !== "",
    )?.trim() ?? "General";

  if (problems.length) return { item: null, problems, name: name || id || "Unnamed CJ product" };

  const days = highest(product.deliveryCycle);
  return {
    problems,
    name,
    item: {
      externalProductId: id,
      supplierSku: typeof product.sku === "string" && product.sku.trim() ? product.sku.trim() : null,
      name,
      category,
      description: cleanText(product.description, 1000),
      imageUrl: typeof product.bigImage === "string" && /^https:\/\//i.test(product.bigImage) ? product.bigImage : null,
      currency: options.currency,
      unitCost: usd === null ? null : round(usd * options.usdRate, 4),
      minimumOrderQuantity: 1,
      leadTimeDays: days !== null && Number.isInteger(days) ? days : days === null ? null : Math.ceil(days),
      stockStatus,
      externalStockQuantity: stockNumber !== null && Number.isInteger(stockNumber) && stockNumber >= 0 ? stockNumber : null,
      source: "cj-dropshipping",
      originalCurrency: "USD",
      originalUnitCost: usd,
      fxRate: options.usdRate,
      fxRateNote: options.rateNote,
    },
  };
}

/**
 * How many times sellers have listed this product on CJ's platform ("listedNum").
 * A popularity hint only: it is NOT a sales figure and must never be shown or scored as one.
 */
export function cjListedCount(product: CjProduct): number | null {
  const value = typeof product.listedNum === "number" ? product.listedNum : typeof product.listedNum === "string" && /^\d+$/.test(product.listedNum.trim()) ? Number(product.listedNum) : null;
  return value !== null && Number.isInteger(value) && value >= 0 ? value : null;
}

export function buildSearchQuery(params: CjSearchParams): string {
  const query = new URLSearchParams();
  const keyword = (params.keyword ?? "").trim().slice(0, 200);
  if (keyword) query.set("keyWord", keyword);
  query.set("page", String(Math.min(1000, Math.max(1, Math.trunc(params.page ?? 1)))));
  query.set("size", String(Math.min(CJ_MAX_PAGE_SIZE, Math.max(1, Math.trunc(params.size ?? 20)))));
  const country = (params.countryCode ?? "").trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(country)) {
    query.set("countryCode", country);
    // CJ documents isWarehouse as "global warehouse search". Stock held in a country
    // is a global-warehouse feature, so ask for both. Not confirmed against live CJ
    // data yet: if a stocked-in-country search still returns nothing, see
    // docs/team-two/source-connections.md.
    query.set("isWarehouse", "true");
  }
  if (params.trendingOnly) query.set("productFlag", "0");
  if (params.mostListedFirst) query.set("orderBy", "1");
  query.append("features", "enable_category");
  query.append("features", "enable_description");
  return query.toString();
}

export async function callCj(
  fetchImpl: FetchLike,
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
): Promise<Record<string, unknown>> {
  let response;
  try {
    response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new CjError("Could not reach CJ Dropshipping. Try again in a minute.", 502);
  }
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new CjError("CJ Dropshipping sent a reply that could not be read.", 502);
  }
  const body = json && typeof json === "object" ? (json as Record<string, unknown>) : {};
  if (response.status === 429) throw new CjError("CJ Dropshipping is limiting requests (one per second). Wait a moment and try again.", 429);
  if (!response.ok || body.result === false) {
    if (response.status === 401 || response.status === 403) {
      throw new CjError("CJ Dropshipping did not accept the API key. Check it in the CJ account and in Vercel.", 502);
    }
    throw new CjError("CJ Dropshipping could not complete the request.", 502);
  }
  return body;
}

export async function getCjAccessToken(apiKey: string, fetchImpl: FetchLike): Promise<string> {
  const body = await callCj(fetchImpl, `${CJ_API_BASE}/authentication/getAccessToken`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ apiKey }),
  });
  const data = body.data && typeof body.data === "object" ? (body.data as Record<string, unknown>) : {};
  if (typeof data.accessToken !== "string" || !data.accessToken) {
    throw new CjError("CJ Dropshipping did not give an access token. Check the API key.", 502);
  }
  return data.accessToken;
}

export function parseCjSearchResponse(body: Record<string, unknown>): CjSearchResult {
  const data = body.data && typeof body.data === "object" ? (body.data as Record<string, unknown>) : {};
  const content = Array.isArray(data.content) ? data.content : [];
  const products: CjProduct[] = [];
  for (const group of content) {
    const list = group && typeof group === "object" ? (group as Record<string, unknown>).productList : null;
    if (Array.isArray(list)) {
      for (const entry of list) if (entry && typeof entry === "object") products.push(entry as CjProduct);
    }
  }
  const total = Number(data.totalRecords);
  return { products, totalRecords: Number.isFinite(total) && total >= 0 ? total : products.length };
}

export const waitForCjRateLimit = () => new Promise<void>((resolve) => setTimeout(resolve, 1100));

export async function searchCjProducts(
  apiKey: string,
  params: CjSearchParams,
  fetchImpl: FetchLike,
  /** CJ allows one call per second, so the search waits a moment after the token call. Tests pass a no-op. */
  wait: () => Promise<void> = waitForCjRateLimit,
): Promise<CjSearchResult> {
  const token = await getCjAccessToken(apiKey, fetchImpl);
  await wait();
  const body = await callCj(fetchImpl, `${CJ_API_BASE}/product/listV2?${buildSearchQuery(params)}`, {
    method: "GET",
    headers: { "CJ-Access-Token": token },
  });
  return parseCjSearchResponse(body);
}

/**
 * A one-off check for "Only products CJ holds in stock in the UK". CJ's docs do not
 * say exactly how to ask for stock held in a country, so this tries several ways with
 * the same search words and reports how many products each returns. It reads only,
 * saves nothing, and never returns the key or a token.
 */
export type WarehouseVariant = { label: string; query: string; totalRecords: number | null; sample: string | null; error: string | null };
export type WarehouseCheckResult = {
  warehouses: Array<{ name: string; countryCode: string }>;
  warehousesError: string | null;
  variants: WarehouseVariant[];
};

/** Other, unrelated common words, so one unlucky search word cannot make UK stock look missing. */
export const BREADTH_WORDS = ["shirt", "phone case", "led light", "dog", "bag", "kitchen"];

export function warehouseVariants(country: string): Array<{ label: string; extra: Record<string, string>; keyword?: string }> {
  return [
    { label: "No country filter (the search that works)", extra: {} },
    { label: `countryCode=${country}`, extra: { countryCode: country } },
    { label: `countryCode=${country} and isWarehouse=true`, extra: { countryCode: country, isWarehouse: "true" } },
    { label: "isWarehouse=true only", extra: { isWarehouse: "true" } },
    { label: `countryCode=${country} and verifiedWarehouse=1`, extra: { countryCode: country, verifiedWarehouse: "1" } },
    { label: `countryCode=${country} and at least 1 in stock`, extra: { countryCode: country, startWarehouseInventory: "1" } },
    { label: "countryCode=US (a control: CJ is known to list US warehouses)", extra: { countryCode: "US" } },
    ...BREADTH_WORDS.map((word) => ({ label: `countryCode=${country} with the word "${word}"`, extra: { countryCode: country }, keyword: word })),
  ];
}

export async function checkCjWarehouseFilter(
  apiKey: string,
  params: { keyword: string; country: string },
  fetchImpl: FetchLike,
  wait: () => Promise<void> = waitForCjRateLimit,
): Promise<WarehouseCheckResult> {
  const token = await getCjAccessToken(apiKey, fetchImpl);
  const headers = { "CJ-Access-Token": token };
  const country = /^[A-Z]{2}$/.test(params.country.toUpperCase()) ? params.country.toUpperCase() : "GB";

  const warehouses: WarehouseCheckResult["warehouses"] = [];
  let warehousesError: string | null = null;
  await wait();
  try {
    const body = await callCj(fetchImpl, `${CJ_API_BASE}/product/globalWarehouseList`, { method: "GET", headers });
    const list = Array.isArray(body.data) ? body.data : [];
    for (const entry of list) {
      if (!entry || typeof entry !== "object") continue;
      const row = entry as Record<string, unknown>;
      const name = typeof row.areaEn === "string" ? row.areaEn : typeof row.nameEn === "string" ? row.nameEn : "";
      const code = typeof row.countryCode === "string" ? row.countryCode : "";
      if (name || code) warehouses.push({ name, countryCode: code });
    }
  } catch (error) {
    warehousesError = error instanceof CjError ? error.message : "Could not read the warehouse list.";
  }

  const variants: WarehouseVariant[] = [];
  for (const variant of warehouseVariants(country)) {
    await wait();
    const query = new URLSearchParams(buildSearchQuery({ keyword: variant.keyword ?? params.keyword, page: 1, size: 5 }));
    for (const [key, value] of Object.entries(variant.extra)) query.set(key, value);
    try {
      const body = await callCj(fetchImpl, `${CJ_API_BASE}/product/listV2?${query.toString()}`, { method: "GET", headers });
      const result = parseCjSearchResponse(body);
      const first = result.products[0];
      variants.push({
        label: variant.label,
        query: Object.entries(variant.extra).map(([k, v]) => `${k}=${v}`).join("&") || "(none)",
        totalRecords: result.totalRecords,
        sample: first && typeof first.nameEn === "string" ? first.nameEn.slice(0, 80) : null,
        error: null,
      });
    } catch (error) {
      variants.push({
        label: variant.label,
        query: Object.entries(variant.extra).map(([k, v]) => `${k}=${v}`).join("&") || "(none)",
        totalRecords: null,
        sample: null,
        error: error instanceof CjError ? error.message : "CJ could not complete this request.",
      });
    }
  }
  return { warehouses, warehousesError, variants };
}
