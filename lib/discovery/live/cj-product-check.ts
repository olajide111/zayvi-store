import { CJ_API_BASE, callCj, CjError, getCjAccessToken, highest, type FetchLike } from "@/lib/discovery/live/cj";

/**
 * Read-only look at one CJ product's current price and stock, so the owner can see when a live
 * product's cost has moved. Nothing is created, changed or published. The API key and token are
 * never returned or logged.
 *
 * CJ docs read on 10 December 2026:
 *   https://developers.cjdropshipping.com/en/api/api2/api/product.html  (Get Product Details, GET product/query?pid=)
 * The page shows `sellPrice` (USD, sometimes a range), `status` ("3" = approved for sale) and, on each
 * variant, an `inventories` list with `countryCode` and `totalInventory`.
 */

export type CjProductCheck = {
  externalProductId: string;
  /** Current CJ price in US dollars. The higher end of a range, as at import, so a cost is never understated. */
  usdCost: number | null;
  /** True when CJ says the product is approved for sale, false when it says otherwise, null when it did not say. */
  onSale: boolean | null;
  /** Units CJ lists across all variants and warehouses, or null when CJ sent no inventory list. */
  stockTotal: number | null;
  /** The same units split by warehouse country code, e.g. { CN: 120, GB: 0 }. */
  stockByCountry: Record<string, number>;
  /**
   * The product's variants (colour/size) with the CJ SKU an order needs, up to 50. Read-only; shown so the
   * owner can copy the right SKU into a CJ order. Not saved anywhere.
   */
  variants?: CjVariantInfo[];
};

export type CjVariantInfo = { sku: string; name: string; usdCost: number | null };

/** CJ product ids are UUID-like. Keep to a short plain id so nothing odd reaches the URL. */
export function cleanCjProductId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}

function wholeNumber(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : NaN;
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export function parseCjProductCheck(body: Record<string, unknown>, requestedId: string): CjProductCheck | null {
  const data = body.data && typeof body.data === "object" && !Array.isArray(body.data) ? (body.data as Record<string, unknown>) : null;
  if (!data) return null;

  const returnedId = typeof data.pid === "string" || typeof data.pid === "number" ? String(data.pid).trim() : "";
  if (returnedId && returnedId !== requestedId) return null;

  const usdCost = highest(data.sellPrice) ?? highest(data.nowPrice);
  if (usdCost === null && data.status === undefined && !Array.isArray(data.variants)) return null;

  const status = data.status === undefined || data.status === null ? null : String(data.status).trim();
  const onSale = status === null || status === "" ? null : status === "3";

  const stockByCountry: Record<string, number> = {};
  let sawInventory = false;
  const variants = Array.isArray(data.variants) ? data.variants : [];
  for (const variant of variants) {
    const inventories = variant && typeof variant === "object" ? (variant as Record<string, unknown>).inventories : null;
    if (!Array.isArray(inventories)) continue;
    for (const entry of inventories) {
      if (!entry || typeof entry !== "object") continue;
      const row = entry as Record<string, unknown>;
      const units = wholeNumber(row.totalInventory);
      if (units === null) continue;
      sawInventory = true;
      const country = typeof row.countryCode === "string" && /^[A-Za-z]{2}$/.test(row.countryCode.trim()) ? row.countryCode.trim().toUpperCase() : "??";
      stockByCountry[country] = (stockByCountry[country] ?? 0) + units;
    }
  }
  const stockTotal = sawInventory ? Object.values(stockByCountry).reduce((sum, n) => sum + n, 0) : null;

  const variantList: CjVariantInfo[] = [];
  for (const variant of variants.slice(0, 50)) {
    if (!variant || typeof variant !== "object") continue;
    const row = variant as Record<string, unknown>;
    const sku = typeof row.variantSku === "string" ? row.variantSku.trim() : "";
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(sku)) continue;
    const rawName = typeof row.variantNameEn === "string" ? row.variantNameEn : typeof row.variantName === "string" ? row.variantName : "";
    const name = rawName.replace(/[\u0000-\u001f\u007f<>]/g, " ").trim().slice(0, 120);
    variantList.push({ sku, name, usdCost: highest(row.variantSellPrice) });
  }

  return { externalProductId: requestedId, usdCost, onSale, stockTotal, stockByCountry, ...(variantList.length ? { variants: variantList } : {}) };
}

const pauseOneSecond = () => new Promise<void>((resolve) => setTimeout(resolve, 1100));

export type CjProductCheckOutcome =
  | { externalProductId: string; ok: true; check: CjProductCheck }
  | { externalProductId: string; ok: false; message: string };

/**
 * Checks several products with one token. CJ allows one call per second, so it waits between calls
 * (tests pass a no-op). A product CJ cannot return is reported on its own; the rest still run.
 * If CJ starts limiting requests the remaining products are reported as not checked, not retried.
 */
export async function checkCjProducts(
  apiKey: string,
  productIds: string[],
  fetchImpl: FetchLike,
  wait: () => Promise<void> = pauseOneSecond,
): Promise<CjProductCheckOutcome[]> {
  const token = await getCjAccessToken(apiKey, fetchImpl);
  const outcomes: CjProductCheckOutcome[] = [];
  let limited = false;
  for (const id of productIds) {
    if (limited) {
      outcomes.push({ externalProductId: id, ok: false, message: "Not checked: CJ asked us to slow down. Try again in a minute." });
      continue;
    }
    await wait();
    try {
      const body = await callCj(fetchImpl, `${CJ_API_BASE}/product/query?pid=${encodeURIComponent(id)}`, {
        method: "GET",
        headers: { "CJ-Access-Token": token },
      });
      const check = parseCjProductCheck(body, id);
      outcomes.push(check
        ? { externalProductId: id, ok: true, check }
        : { externalProductId: id, ok: false, message: "CJ did not return this product. It may have been removed." });
    } catch (error) {
      if (error instanceof CjError && error.statusCode === 429) limited = true;
      outcomes.push({
        externalProductId: id,
        ok: false,
        message: error instanceof CjError ? error.message : "Could not read this product from CJ Dropshipping.",
      });
    }
  }
  return outcomes;
}
