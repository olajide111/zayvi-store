import { CJ_API_BASE, CjError, callCj, getCjAccessToken, type FetchLike } from "@/lib/discovery/live/cj";

/**
 * Creates ONE order at CJ Dropshipping, unpaid. This never pays: payType is forced to 3
 * ("create only") and nothing here calls CJ's pay endpoint, so no money can move from here.
 * A sandbox order is simulated by CJ and creates nothing real.
 *
 * CJ docs read on 10 December 2026:
 *   https://developers.cjdropshipping.com/en/api/api2/api/shopping.html  (POST shopping/order/createOrderV2)
 */

const COUNTRIES = new Set(["GB", "US", "NG"]);
const textField = /^[^\u0000-\u001f\u007f<>]{1,200}$/;

export type CjCreateOrderInput = {
  orderNumber: string;
  shippingCountryCode: string;
  shippingCountry: string;
  shippingProvince: string;
  shippingCity: string;
  shippingAddress: string;
  shippingZip?: string;
  shippingCustomerName: string;
  email?: string;
  logisticName: string;
  fromCountryCode: string;
  isSandbox: 0 | 1;
  products: { sku: string; quantity: number }[];
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function clean(value: unknown, max = 200): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return v && v.length <= max && textField.test(v) ? v : null;
}

/**
 * Checks and rebuilds the order from a whitelist. Anything else in the request is dropped, and
 * payType is not accepted from the caller at all. Returns plain-language problems if it is not safe to send.
 */
export function cleanCjCreateOrder(body: unknown): { ok: true; order: CjCreateOrderInput } | { ok: false; error: string } {
  const input = record(body);
  const orderNumber = clean(input.orderNumber, 64);
  if (!orderNumber || !/^[A-Za-z0-9_-]{1,64}$/.test(orderNumber)) return { ok: false, error: "The order number must be letters, numbers, - and _ only." };
  const code = clean(input.shippingCountryCode, 2)?.toUpperCase() ?? "";
  if (!COUNTRIES.has(code)) return { ok: false, error: "CJ orders are only set up for the UK, US and Nigeria." };
  const from = clean(input.fromCountryCode, 2)?.toUpperCase() ?? "";
  if (!/^[A-Z]{2}$/.test(from)) return { ok: false, error: "Choose the country the stock ships from (for example CN, US or GB)." };

  const required = {
    shippingCountry: clean(input.shippingCountry),
    shippingProvince: clean(input.shippingProvince),
    shippingCity: clean(input.shippingCity),
    shippingAddress: clean(input.shippingAddress),
    shippingCustomerName: clean(input.shippingCustomerName),
    logisticName: clean(input.logisticName, 120),
  };
  const missing = Object.entries(required).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) return { ok: false, error: `These details are missing or not valid: ${missing.join(", ")}.` };

  const rows = Array.isArray(input.products) ? input.products : [];
  if (!rows.length || rows.length > 20) return { ok: false, error: "An order needs between 1 and 20 supplier lines." };
  const products: { sku: string; quantity: number }[] = [];
  for (const row of rows) {
    const r = record(row);
    const sku = clean(r.sku, 80);
    const quantity = r.quantity;
    if (!sku || typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) {
      return { ok: false, error: "Every line needs a supplier SKU and a quantity from 1 to 100." };
    }
    products.push({ sku, quantity });
  }
  const zip = input.shippingZip === undefined ? undefined : clean(input.shippingZip, 20) ?? undefined;
  const email = input.email === undefined ? undefined : clean(input.email, 120) ?? undefined;
  return {
    ok: true,
    order: {
      orderNumber,
      shippingCountryCode: code,
      shippingCountry: required.shippingCountry!,
      shippingProvince: required.shippingProvince!,
      shippingCity: required.shippingCity!,
      shippingAddress: required.shippingAddress!,
      ...(zip ? { shippingZip: zip } : {}),
      shippingCustomerName: required.shippingCustomerName!,
      ...(email ? { email } : {}),
      logisticName: required.logisticName!,
      fromCountryCode: from,
      isSandbox: input.isSandbox === 0 ? 0 : 1, // anything but an explicit 0 is a sandbox order
      products,
    },
  };
}

export type CjCreatedOrder = { cjOrderId: string; sandbox: boolean; shipmentOrderId: string | null };

export function parseCjCreateResponse(body: Record<string, unknown>, sandbox: boolean): CjCreatedOrder | null {
  if (body.result === false || (body.code !== undefined && String(body.code) !== "200")) return null;
  const data = record(body.data);
  const id = typeof data.orderId === "string" || typeof data.orderId === "number" ? String(data.orderId).trim() : "";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
  const ship = typeof data.shipmentOrderId === "string" || typeof data.shipmentOrderId === "number" ? String(data.shipmentOrderId).trim() : "";
  return { cjOrderId: id, sandbox, shipmentOrderId: /^[A-Za-z0-9_-]{1,64}$/.test(ship) ? ship : null };
}

export async function createCjOrder(apiKey: string, order: CjCreateOrderInput, fetchImpl: FetchLike): Promise<CjCreatedOrder> {
  const token = await getCjAccessToken(apiKey, fetchImpl);
  const body = await callCj(fetchImpl, `${CJ_API_BASE}/shopping/order/createOrderV2`, {
    method: "POST",
    headers: { "CJ-Access-Token": token, "Content-Type": "application/json" },
    // payType 3 = create only. It is set here and is not taken from the request.
    body: JSON.stringify({ ...order, payType: 3 }),
  });
  const created = parseCjCreateResponse(body, order.isSandbox === 1);
  if (!created) {
    const message = typeof body.message === "string" ? body.message.replace(/[\u0000-\u001f\u007f<>]/g, " ").slice(0, 200) : "";
    throw new CjError(`CJ did not create the order.${message ? ` CJ said: ${message}` : ""}`, 502);
  }
  return created;
}
