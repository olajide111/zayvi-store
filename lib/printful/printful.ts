/**
 * Printful connector, DRAFT ONLY.
 *
 * - Reads the token from PRINTFUL_API_TOKEN (server side, never sent to the browser or returned in a reply).
 * - Creates DRAFT orders: the request never sends `confirm`, so Printful holds the order unpaid and
 *   nothing is charged or produced. There is deliberately no confirm/pay function in this file.
 * - Everything the caller sends is rebuilt from a whitelist before it goes out.
 *
 * Printful API: https://developers.printful.com/docs/  (POST /orders is a draft unless confirm=true)
 */

export const PRINTFUL_API_BASE = "https://api.printful.com";

export type PrintfulFetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export class PrintfulError extends Error {
  readonly statusCode: number;
  /** Printful's own HTTP status when it answered, so callers can tell "not found" from "unreachable". */
  upstreamStatus?: number;
  constructor(message: string, statusCode = 502, upstreamStatus?: number) {
    super(message);
    this.name = "PrintfulError";
    this.statusCode = statusCode;
    this.upstreamStatus = upstreamStatus;
  }
}

const COUNTRIES = new Set(["GB", "US", "NG"]);
const textField = /^[^\u0000-\u001f\u007f<>]{1,200}$/;

export type PrintfulDraftInput = {
  externalId: string;
  recipient: {
    name: string;
    address1: string;
    address2?: string;
    city: string;
    stateCode?: string;
    countryCode: string;
    zip: string;
    email?: string;
  };
  items: { variantId: number; quantity: number; fileUrl: string; placement?: PrintfulPlacement }[];
};

/**
 * Print areas the owner may choose. Anything else is refused. "default" is the front print and is sent as
 * Printful's default (no type), so existing drafts are unchanged. Printful's own names, read from its catalog.
 */
export const PRINTFUL_PLACEMENTS = ["default", "back", "front_dtf", "back_dtf", "front_dtf_hat", "chest_left_dtf"] as const;
export type PrintfulPlacement = (typeof PRINTFUL_PLACEMENTS)[number];

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function clean(value: unknown, max = 200): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return v && v.length <= max && textField.test(v) ? v : null;
}

function httpsUrl(value: unknown): string | null {
  const v = clean(value, 500);
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

export function cleanPrintfulDraft(body: unknown): { ok: true; order: PrintfulDraftInput } | { ok: false; error: string } {
  const input = record(body);
  const externalId = clean(input.externalId, 64);
  if (!externalId || !/^[A-Za-z0-9_-]{1,64}$/.test(externalId)) return { ok: false, error: "The order reference must be letters, numbers, - and _ only." };
  const r = record(input.recipient);
  const countryCode = clean(r.countryCode, 2)?.toUpperCase() ?? "";
  if (!COUNTRIES.has(countryCode)) return { ok: false, error: "Printful orders are only set up for the UK, US and Nigeria." };
  const required = { name: clean(r.name), address1: clean(r.address1), city: clean(r.city), zip: clean(r.zip, 20) };
  const missing = Object.entries(required).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) return { ok: false, error: `These delivery details are missing or not valid: ${missing.join(", ")}.` };
  const stateCode = r.stateCode === undefined ? undefined : clean(r.stateCode, 10) ?? undefined;
  if (countryCode === "US" && !stateCode) return { ok: false, error: "US orders need a state code." };
  const address2 = r.address2 === undefined ? undefined : clean(r.address2) ?? undefined;
  const email = r.email === undefined ? undefined : clean(r.email, 120) ?? undefined;

  const rows = Array.isArray(input.items) ? input.items : [];
  if (!rows.length || rows.length > 20) return { ok: false, error: "An order needs between 1 and 20 items." };
  const items: PrintfulDraftInput["items"] = [];
  for (const row of rows) {
    const i = record(row);
    const variantId = i.variantId;
    const quantity = i.quantity;
    const fileUrl = httpsUrl(i.fileUrl);
    if (typeof variantId !== "number" || !Number.isSafeInteger(variantId) || variantId < 1) return { ok: false, error: "Every item needs a Printful variant number." };
    if (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) return { ok: false, error: "Every item needs a quantity from 1 to 100." };
    if (!fileUrl) return { ok: false, error: "Every item needs a design file at an https address." };
    const placementRaw = i.placement;
    if (placementRaw !== undefined && !(typeof placementRaw === "string" && (PRINTFUL_PLACEMENTS as readonly string[]).includes(placementRaw))) {
      return { ok: false, error: `Choose a print area from: ${PRINTFUL_PLACEMENTS.join(", ")}.` };
    }
    items.push({ variantId, quantity, fileUrl, ...(placementRaw && placementRaw !== "default" ? { placement: placementRaw as PrintfulPlacement } : {}) });
  }
  return {
    ok: true,
    order: {
      externalId,
      recipient: {
        name: required.name!,
        address1: required.address1!,
        ...(address2 ? { address2 } : {}),
        city: required.city!,
        ...(stateCode ? { stateCode } : {}),
        countryCode,
        zip: required.zip!,
        ...(email ? { email } : {}),
      },
      items,
    },
  };
}

/** The exact JSON sent to Printful. No `confirm` field: that is what keeps it a draft. */
export function buildPrintfulDraftBody(order: PrintfulDraftInput) {
  return {
    external_id: order.externalId,
    recipient: {
      name: order.recipient.name,
      address1: order.recipient.address1,
      ...(order.recipient.address2 ? { address2: order.recipient.address2 } : {}),
      city: order.recipient.city,
      ...(order.recipient.stateCode ? { state_code: order.recipient.stateCode } : {}),
      country_code: order.recipient.countryCode,
      zip: order.recipient.zip,
      ...(order.recipient.email ? { email: order.recipient.email } : {}),
    },
    items: order.items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity, files: [{ ...(i.placement ? { type: i.placement } : {}), url: i.fileUrl }] })),
  };
}

export type PrintfulDraft = { printfulOrderId: number; status: string };

export function parsePrintfulOrder(body: unknown): PrintfulDraft | null {
  const b = record(body);
  if (b.code !== undefined && Number(b.code) !== 200) return null;
  const result = record(b.result);
  const id = result.id;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) return null;
  const status = typeof result.status === "string" ? result.status.replace(/[^a-z_]/gi, "").slice(0, 30) : "unknown";
  return { printfulOrderId: id, status };
}

async function call(token: string, path: string, fetchImpl: PrintfulFetch, init?: { method?: string; body?: string }) {
  let res;
  try {
    res = await fetchImpl(`${PRINTFUL_API_BASE}${path}`, {
      method: init?.method ?? "GET",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      ...(init?.body ? { body: init.body } : {}),
    });
  } catch {
    throw new PrintfulError("Could not reach Printful.", 502);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const err = record(record(body).error);
    const message = typeof err.message === "string" ? err.message.replace(/[\u0000-\u001f\u007f<>]/g, " ").slice(0, 200) : "";
    throw new PrintfulError(`Printful did not accept the request.${message ? ` Printful said: ${message}` : ""}`, res.status === 401 || res.status === 403 ? 502 : 502, res.status);
  }
  return body;
}

/**
 * Read-only check that the token works. Uses the orders list (the scope the token has),
 * because a single-store token is not allowed to list stores. Returns no order details.
 */
export async function checkPrintfulConnection(token: string, fetchImpl: PrintfulFetch): Promise<{ storeName: string }> {
  await call(token, "/orders?limit=1", fetchImpl);
  return { storeName: "your Printful store" };
}

export async function createPrintfulDraft(token: string, order: PrintfulDraftInput, fetchImpl: PrintfulFetch): Promise<PrintfulDraft> {
  const body = await call(token, "/orders", fetchImpl, { method: "POST", body: JSON.stringify(buildPrintfulDraftBody(order)) });
  const created = parsePrintfulOrder(body);
  if (!created) throw new PrintfulError("Printful did not return an order number.", 502);
  return created;
}

export type PrintfulOrderView = {
  id: number;
  status: string;
  externalId: string | null;
  items: Array<{
    variantId: number | null;
    name: string;
    quantity: number;
    files: Array<{ type: string; status: string; previewUrl: string | null; filename: string; position: { areaWidth: number; areaHeight: number; width: number; height: number; top: number; left: number } | null }>;
  }>;
};

const safeText = (value: unknown, max = 120) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f<>]/g, " ").slice(0, max) : "");
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);

/** Pure: shapes Printful's order reply into the few fields a reviewer needs. Drops everything else. */
export function parsePrintfulOrderView(body: unknown): PrintfulOrderView | null {
  const result = record(record(body).result);
  const id = result.id;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) return null;
  const items = (Array.isArray(result.items) ? result.items : []).slice(0, 20).map((raw) => {
    const item = record(raw);
    const files = (Array.isArray(item.files) ? item.files : []).slice(0, 10).map((f) => {
      const file = record(f);
      const pos = record(file.position);
      const preview = typeof file.preview_url === "string" && /^https:\/\/[^\s]+$/.test(file.preview_url) ? file.preview_url : null;
      return {
        type: safeText(file.type, 40),
        status: safeText(file.status, 40),
        previewUrl: preview,
        filename: safeText(file.filename, 120),
        position: Object.keys(pos).length ? { areaWidth: num(pos.area_width), areaHeight: num(pos.area_height), width: num(pos.width), height: num(pos.height), top: num(pos.top), left: num(pos.left) } : null,
      };
    });
    return { variantId: typeof item.variant_id === "number" ? item.variant_id : null, name: safeText(item.name), quantity: num(item.quantity), files };
  });
  return { id, status: safeText(result.status, 30), externalId: typeof result.external_id === "string" ? safeText(result.external_id, 64) : null, items };
}

/** Read-only: looks up one order so a draft can be checked. Cannot change, confirm or pay anything. */
export async function getPrintfulOrder(token: string, orderId: number, fetchImpl: PrintfulFetch): Promise<PrintfulOrderView> {
  if (!Number.isSafeInteger(orderId) || orderId < 1) throw new PrintfulError("Enter a valid Printful order number.", 400);
  const body = await call(token, `/orders/${orderId}`, fetchImpl);
  const view = parsePrintfulOrderView(body);
  if (!view) throw new PrintfulError("Printful did not return that order.", 502);
  return view;
}

// ---- Read-only checks used to verify Hammy's variant mapping (nothing here creates, confirms or pays an order) ----

export type PrintfulCheckRecipient = { address1: string; city: string; country_code: string; state_code?: string; zip: string };
export type PrintfulCheckItem = { variantId: number; quantity: number; fileUrl?: string; placement?: PrintfulPlacement };

const money = (value: unknown): number | null => {
  const n = typeof value === "string" && value.trim() ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

export type PrintfulVariantInfo = { variantId: number; name: string; inStock: boolean; regions: { region: string; status: string }[]; catalogPrice: number | null; currency: string | null };

export function parsePrintfulVariant(body: unknown): PrintfulVariantInfo | null {
  const result = record(record(body).result);
  const v = record(result.variant);
  const id = v.id;
  if (typeof id !== "number") return null;
  const regions = Array.isArray(v.availability_status) ? v.availability_status.flatMap(item => {
    const r = record(item);
    return typeof r.region === "string" && typeof r.status === "string" ? [{ region: r.region.slice(0, 40), status: r.status.slice(0, 40) }] : [];
  }) : [];
  return { variantId: id, name: typeof v.name === "string" ? v.name.slice(0, 160) : "", inStock: v.in_stock === true, regions, catalogPrice: money(v.price), currency: typeof record(result.product).currency === "string" ? String(record(result.product).currency).slice(0, 8) : null };
}

export async function getPrintfulVariant(token: string, variantId: number, fetchImpl: PrintfulFetch): Promise<PrintfulVariantInfo> {
  if (!Number.isSafeInteger(variantId) || variantId < 1) throw new PrintfulError("Not a valid variant.", 400);
  const info = parsePrintfulVariant(await call(token, `/products/variant/${variantId}`, fetchImpl));
  if (!info) throw new PrintfulError("Printful did not return that variant.", 502);
  return info;
}

export type PrintfulShippingRate = { id: string; name: string; rate: number; currency: string; minDays: number | null; maxDays: number | null };

export function parsePrintfulShippingRates(body: unknown): PrintfulShippingRate[] {
  const result = record(body).result;
  if (!Array.isArray(result)) return [];
  return result.flatMap(item => {
    const r = record(item);
    const rate = money(r.rate);
    if (rate === null || typeof r.name !== "string") return [];
    const days = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null);
    return [{ id: typeof r.id === "string" ? r.id.slice(0, 40) : "", name: r.name.slice(0, 80), rate, currency: typeof r.currency === "string" ? r.currency.slice(0, 8) : "", minDays: days(r.minDeliveryDays), maxDays: days(r.maxDeliveryDays) }];
  });
}

const checkItems = (items: PrintfulCheckItem[], withFiles: boolean) => items.map(i => ({
  variant_id: i.variantId,
  quantity: i.quantity,
  ...(withFiles && i.fileUrl ? { files: [{ ...(i.placement && i.placement !== "default" ? { type: i.placement } : {}), url: i.fileUrl }] } : {}),
}));

export async function getPrintfulShippingRates(token: string, recipient: PrintfulCheckRecipient, items: PrintfulCheckItem[], fetchImpl: PrintfulFetch): Promise<PrintfulShippingRate[]> {
  const body = await call(token, "/shipping/rates", fetchImpl, { method: "POST", body: JSON.stringify({ recipient, items: checkItems(items, false), currency: "GBP", locale: "en_GB" }) });
  return parsePrintfulShippingRates(body);
}

export type PrintfulCostEstimate = { currency: string; subtotal: number | null; shipping: number | null; fulfilmentFee: number | null; digitization: number | null; additionalFee: number | null; tax: number | null; vat: number | null; total: number | null };

export function parsePrintfulCostEstimate(body: unknown): PrintfulCostEstimate | null {
  const costs = record(record(record(body).result).costs);
  if (!Object.keys(costs).length) return null;
  return {
    currency: typeof costs.currency === "string" ? costs.currency.slice(0, 8) : "",
    subtotal: money(costs.subtotal), shipping: money(costs.shipping), fulfilmentFee: money(costs.fulfillment_fee), digitization: money(costs.digitization),
    additionalFee: money(costs.additional_fee), tax: money(costs.tax), vat: money(costs.vat), total: money(costs.total),
  };
}

/** Printful's own cost estimate for an order that would be made. Read only: no order is created. */
export async function estimatePrintfulCosts(token: string, recipient: PrintfulCheckRecipient, items: PrintfulCheckItem[], fetchImpl: PrintfulFetch): Promise<PrintfulCostEstimate> {
  const body = await call(token, "/orders/estimate-costs", fetchImpl, { method: "POST", body: JSON.stringify({ recipient, items: checkItems(items, true), currency: "GBP" }) });
  const estimate = parsePrintfulCostEstimate(body);
  if (!estimate) throw new PrintfulError("Printful did not return a cost estimate.", 502);
  return estimate;
}

export type PrintfulDraftReview = {
  id: number;
  items: PrintfulOrderView["items"];
  recipient: {
    name: string; line1: string; line2: string; city: string; postcode: string; countryCode: string;
  } | null;
  costs: PrintfulCostEstimate | null;
};

/** Reviews only a draft whose Printful reference matches the linked allocation. */
export async function getPrintfulDraftReview(
  token: string,
  orderId: number,
  references: string[],
  fetchImpl: PrintfulFetch,
): Promise<PrintfulDraftReview> {
  if (!Number.isSafeInteger(orderId) || orderId < 1) throw new PrintfulError("Enter a valid Printful order number.", 400);
  const body = await call(token, `/orders/${orderId}`, fetchImpl);
  const order = parsePrintfulOrderView(body);
  if (order?.id !== orderId || !order.externalId || !references.includes(order.externalId)) {
    throw new PrintfulError("The Printful reference does not match this allocation.", 409);
  }
  if (order.status !== "draft") throw new PrintfulError("Printful no longer shows this order as a draft. Refresh its status.", 409);

  const result = record(record(body).result);
  const savedRecipient = record(result.recipient);
  const recipient = savedRecipient.address1 ? {
    name: safeText(savedRecipient.name).trim(),
    line1: safeText(savedRecipient.address1, 200).trim(),
    line2: safeText(savedRecipient.address2, 200).trim(),
    city: safeText(savedRecipient.city).trim(),
    postcode: safeText(savedRecipient.zip, 20).trim(),
    countryCode: safeText(savedRecipient.country_code, 2).toUpperCase(),
  } : null;
  const savedItems = Array.isArray(result.items) ? result.items : [];
  const items = order.items.map((item, itemIndex) => ({
    ...item,
    name: safeText(record(record(savedItems[itemIndex]).product).name, 180) || item.name,
    files: item.files.map(file => ({ ...file, previewUrl: httpsUrl(file.previewUrl) })),
  }));
  const costs = parsePrintfulCostEstimate(body);
  return {
    id: order.id, recipient, items,
    costs: costs && costs.total !== null && /^[A-Z]{3}$/.test(costs.currency) ? costs : null,
  };
}

// ---- One Printful order per Zayvi supplier allocation (draft only; nothing here confirms or pays) ----

export type PrintfulOrderStatus = {
  id: number;
  state: string;
  shipments: { shipmentId: number; carrier: string | null; trackingNumber: string | null; trackingUrl: string | null; status: string | null; shippedAt: string | null }[];
};

/** Pure: id, state and every shipment (split shipments each keep their own tracking). */
export function parsePrintfulOrderStatus(body: unknown): PrintfulOrderStatus | null {
  const result = record(record(body).result);
  if (typeof result.id !== "number" || !Number.isSafeInteger(result.id) || result.id < 1) return null;
  const text = (value: unknown, max: number) => (typeof value === "string" && value.length <= max ? value.replace(/[\u0000-\u001f\u007f<>]/g, " ").trim() || null : null);
  const shipments = (Array.isArray(result.shipments) ? result.shipments : []).slice(0, 20).flatMap((raw) => {
    const s = record(raw);
    if (typeof s.id !== "number" || !Number.isSafeInteger(s.id) || s.id < 1) return [];
    const shipped = typeof s.shipped_at === "number" ? new Date(s.shipped_at * 1000).toISOString() : null;
    return [{
      shipmentId: s.id, carrier: text(s.carrier, 120), trackingNumber: text(s.tracking_number, 180),
      trackingUrl: typeof s.tracking_url === "string" && /^https:\/\/\S{1,480}$/.test(s.tracking_url) ? s.tracking_url : null,
      status: text(s.status, 40), shippedAt: shipped,
    }];
  });
  return { id: result.id, state: typeof result.status === "string" ? result.status.slice(0, 30) : "unknown", shipments };
}

/** Read-only lookup by Zayvi's stable key. Returns null only when Printful says it has no such order. */
export async function getPrintfulOrderByExternalId(token: string, externalId: string, fetchImpl: PrintfulFetch): Promise<PrintfulOrderStatus | null> {
  if (!/^zv[0-9a-f]{30}$/.test(externalId)) throw new PrintfulError("That is not a Zayvi order key.", 400);
  try {
    const parsed = parsePrintfulOrderStatus(await call(token, `/orders/@${externalId}`, fetchImpl));
    if (!parsed) throw new PrintfulError("Printful did not return that order.", 502);
    return parsed;
  } catch (error) {
    if (error instanceof PrintfulError && error.upstreamStatus === 404) return null;
    throw error;
  }
}

/** Read-only refresh of a known Printful order. */
export async function getPrintfulOrderStatus(token: string, orderId: number, fetchImpl: PrintfulFetch): Promise<PrintfulOrderStatus> {
  if (!Number.isSafeInteger(orderId) || orderId < 1) throw new PrintfulError("Enter a valid Printful order number.", 400);
  const parsed = parsePrintfulOrderStatus(await call(token, `/orders/${orderId}`, fetchImpl));
  if (!parsed) throw new PrintfulError("Printful did not return that order.", 502);
  return parsed;
}
