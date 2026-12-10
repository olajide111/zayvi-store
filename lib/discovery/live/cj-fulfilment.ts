import { CJ_API_BASE, CjError, callCj, getCjAccessToken, waitForCjRateLimit, type FetchLike } from "./cj";

export type CjFulfilmentRequest =
  | { action: "variants"; productId: string }
  | { action: "quote"; variantId: string; origin: string; market: "GB" | "NG" };

type Warehouse = { country: string; quantity: number };
export type CjVariant = { id: string; label: string; sku: string; unitUsd: number | null; warehouses: Warehouse[] };
export type CjFreight = { name: string; priceUsd: number; transit: string };

const identifier = /^[a-z0-9-]{1,40}$/i;
const countryCode = /^[A-Z]{2}$/;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function label(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 200) : "";
}

function amount(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value.trim()))) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function parseCjFulfilmentRequest(body: unknown): CjFulfilmentRequest | null {
  const input = record(body);
  const productId = label(input.productId);
  if (input.action === "variants" && identifier.test(productId)) return { action: "variants", productId };
  const variantId = label(input.variantId);
  const origin = label(input.origin);
  const market = input.market;
  if (input.action === "quote" && identifier.test(variantId) && countryCode.test(origin) && (market === "GB" || market === "NG")) {
    return { action: "quote", variantId, origin, market };
  }
  return null;
}

function responseData(response: Record<string, unknown>): unknown {
  if (response.success === false || (response.code !== undefined && String(response.code) !== "200")) {
    throw new CjError("CJ could not check stock or shipping for this item.");
  }
  return response.data;
}

function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new CjError("CJ did not return the expected stock or shipping details.");
  return value;
}

function warehouses(value: unknown, quantityField: "totalInventory" | "totalInventoryNum"): Warehouse[] {
  const result = new Map<string, number>();
  for (const entry of Array.isArray(value) ? value : []) {
    const row = record(entry);
    const country = label(row.countryCode);
    const quantity = amount(row[quantityField]);
    if (countryCode.test(country) && quantity !== null && Number.isSafeInteger(quantity)) {
      result.set(country, Math.max(result.get(country) ?? 0, quantity));
    }
  }
  return [...result].map(([country, quantity]) => ({ country, quantity }));
}

/** On-demand estimates only. No catalogue, ordering or payment writes. */
export async function checkCjFulfilment(
  apiKey: string, input: CjFulfilmentRequest, fetchImpl: FetchLike, wait = waitForCjRateLimit,
): Promise<{ variants: CjVariant[] } | { freight: CjFreight[] }> {
  const token = await getCjAccessToken(apiKey, fetchImpl);
  const headers = { "CJ-Access-Token": token };
  await wait();
  if (input.action === "variants") {
    const query = new URLSearchParams({ pid: input.productId });
    const metadata = array(responseData(await callCj(fetchImpl, `${CJ_API_BASE}/product/variant/query?${query}`, { method: "GET", headers })));
    if (!metadata.length) return { variants: [] };
    await wait();
    const inventory = record(responseData(await callCj(fetchImpl, `${CJ_API_BASE}/product/stock/getInventoryByPid?${query}`, { method: "GET", headers })));
    const variantStock = new Map(array(inventory.variantInventories).map(entry => {
      const row = record(entry);
      return [label(row.vid), warehouses(row.inventory, "totalInventory")] as const;
    }));
    const variants: CjVariant[] = [];
    for (const entry of metadata) {
      const row = record(entry);
      const id = label(row.vid);
      if (!identifier.test(id)) continue;
      const sku = label(row.variantSku);
      variants.push({
        id, label: label(row.variantKey) || label(row.variantNameEn) || sku || id,
        sku, unitUsd: amount(row.variantSellPrice), warehouses: variantStock.get(id) ?? [],
      });
    }
    return { variants };
  }

  const query = new URLSearchParams({ vid: input.variantId });
  const stock = array(responseData(await callCj(fetchImpl, `${CJ_API_BASE}/product/stock/queryByVid?${query}`, { method: "GET", headers })));
  if (!warehouses(stock, "totalInventoryNum").some(row => row.country === input.origin && row.quantity > 0)) {
    throw new CjError("CJ no longer reports stock for this variant in the selected country. Check stock again.", 409);
  }
  await wait();
  const options = array(responseData(await callCj(fetchImpl, `${CJ_API_BASE}/logistic/freightCalculate`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      startCountryCode: input.origin,
      endCountryCode: input.market,
      products: [{ quantity: 1, vid: input.variantId }],
    }),
  })));
  const freight: CjFreight[] = [];
  for (const entry of options) {
    const row = record(entry);
    const name = label(row.logisticName);
    const priceUsd = amount(row.logisticPrice);
    if (name && priceUsd !== null) freight.push({ name, priceUsd, transit: label(row.logisticAging) });
  }
  return { freight };
}
