/**
 * Prepares (never sends) a CJ Dropshipping "create order" body from a paid Zayvi order.
 * Field names follow CJ's POST /shopping/order/createOrderV2. payType 3 means "create only, do not pay",
 * so building this body can never spend money, and nothing here talks to CJ or touches the CJ key.
 */
export type CjOrderLine = { productName: string; supplierSku?: string | null; quantity: number };
export type CjOrderInput = {
  orderNumber: string;
  customerName: string;
  email?: string | null;
  paymentStatus: string;
  marketCode: string;
  address?: { line1?: string; line2?: string; city?: string; region?: string; postcode?: string; countryCode?: string } | null;
  lines: CjOrderLine[];
  logisticName: string;
  fromCountryCode?: string;
  sandbox: boolean;
};
export type CjOrderPrep = { ok: boolean; problems: string[]; payload: Record<string, unknown> | null };

const COUNTRY: Record<string, string> = { GB: "United Kingdom", NG: "Nigeria", US: "United States" };

export function buildCjOrder(input: CjOrderInput): CjOrderPrep {
  const problems: string[] = [];
  if (input.paymentStatus !== "paid") problems.push("The customer has not paid this order yet.");
  const a = input.address;
  const code = (a?.countryCode || input.marketCode || "").toUpperCase();
  if (!a) problems.push("No delivery address is saved.");
  if (a && !a.line1?.trim()) problems.push("Address line 1 is empty.");
  if (a && !a.city?.trim()) problems.push("City is empty.");
  if (a && !a.region?.trim()) problems.push("County or state is empty (CJ requires a province).");
  if (!COUNTRY[code]) problems.push(`Country "${code || "unknown"}" is not set up for CJ orders.`);
  if (!input.customerName.trim()) problems.push("Customer name is empty.");
  if (!input.logisticName.trim()) problems.push("Type the CJ shipping method name (for example the one CJ quotes for this product).");
  const lines = input.lines.filter((line) => line.quantity > 0);
  if (!lines.length) problems.push("No supplier lines on this order.");
  for (const line of lines) {
    if (!line.supplierSku?.trim()) problems.push(`"${line.productName}" has no supplier SKU, so CJ cannot match it.`);
  }
  if (problems.length) return { ok: false, problems, payload: null };
  const address = a!;
  return {
    ok: true,
    problems: [],
    payload: {
      orderNumber: input.orderNumber,
      shippingCountryCode: code,
      shippingCountry: COUNTRY[code],
      shippingProvince: address.region!.trim(),
      shippingCity: address.city!.trim(),
      shippingAddress: [address.line1, address.line2].map((v) => (v || "").trim()).filter(Boolean).join(", "),
      ...(address.postcode?.trim() ? { shippingZip: address.postcode.trim() } : {}),
      shippingCustomerName: input.customerName.trim(),
      ...(input.email?.trim() ? { email: input.email.trim() } : {}),
      logisticName: input.logisticName.trim(),
      fromCountryCode: (input.fromCountryCode || "CN").toUpperCase(),
      payType: 3,
      isSandbox: input.sandbox ? 1 : 0,
      products: lines.map((line) => ({ sku: line.supplierSku!.trim(), quantity: line.quantity })),
    },
  };
}
