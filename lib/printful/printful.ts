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
  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = "PrintfulError";
    this.statusCode = statusCode;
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
  items: { variantId: number; quantity: number; fileUrl: string }[];
};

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
    items.push({ variantId, quantity, fileUrl });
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
    items: order.items.map((i) => ({ variant_id: i.variantId, quantity: i.quantity, files: [{ url: i.fileUrl }] })),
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
    throw new PrintfulError(`Printful did not accept the request.${message ? ` Printful said: ${message}` : ""}`, res.status === 401 || res.status === 403 ? 502 : 502);
  }
  return body;
}

/** Read-only check that the token works. Returns the store name and nothing else. */
export async function checkPrintfulConnection(token: string, fetchImpl: PrintfulFetch): Promise<{ storeName: string }> {
  const body = await call(token, "/store", fetchImpl);
  const result = record(record(body).result);
  const name = typeof result.name === "string" ? result.name.replace(/[\u0000-\u001f\u007f<>]/g, " ").slice(0, 100) : "";
  return { storeName: name || "your Printful store" };
}

export async function createPrintfulDraft(token: string, order: PrintfulDraftInput, fetchImpl: PrintfulFetch): Promise<PrintfulDraft> {
  const body = await call(token, "/orders", fetchImpl, { method: "POST", body: JSON.stringify(buildPrintfulDraftBody(order)) });
  const created = parsePrintfulOrder(body);
  if (!created) throw new PrintfulError("Printful did not return an order number.", 502);
  return created;
}
