import { hammyCatalogueUuid } from "./hammy-catalogue-ids";
import { buildHammyCatalogueSeed } from "./hammy-store-catalogue";
import { PRINTFUL_SUPPLIER } from "./hammy-printful";

/**
 * Staff-only UK test checkout for Hammy. Pure helpers: build the order request, and the Printful supplier offers
 * the allocation planner needs. Nothing here talks to a payment provider or to Printful.
 */

/** Worst-case Printful production cost per product in GBP (excludes shipping and tax), read live from Printful on 11 Dec 2026.
 *  Hoodie and polo use their 2XL price so the margin check never passes on a cheaper size by mistake. */
export const HAMMY_PRINTFUL_UNIT_COST_GBP: Record<string, number> = {
  "hammy-print-build-slowly-tee": 8.92,
  "hammy-print-still-becoming-hoodie": 19.0,
  "hammy-print-steady-always-polo": 13.35,
  "hammy-print-quiet-confidence-crop": 12.19,
  "hammy-print-steady-always-cap": 12.99,
};

export const HAMMY_TEST_MAX_QUANTITY = 3;

export type SupplierOfferBody = {
  supplierId: string; productId: string; supplierSku: string; currency: "GBP";
  unitCost: number; minimumOrderQuantity: 1; leadTimeDays: 4; stockStatus: "in_stock";
};

/** One offer per Hammy product against the Printful supplier. Safe to send again (the backend upserts). */
export function hammyPrintfulOfferBodies(supplierId: string): SupplierOfferBody[] {
  return buildHammyCatalogueSeed().products.map((product) => ({
    supplierId, productId: product.uuid, supplierSku: product.productId, currency: "GBP" as const,
    unitCost: HAMMY_PRINTFUL_UNIT_COST_GBP[product.productId], minimumOrderQuantity: 1 as const, leadTimeDays: 4 as const, stockStatus: "in_stock" as const,
  }));
}

export function findPrintfulSupplier<T extends { id: string; supplierCode?: string | null; name?: string | null; website?: string | null; marketCode?: string | null }>(suppliers: T[]): T | undefined {
  return suppliers.find((s) => s.supplierCode === PRINTFUL_SUPPLIER.code) ?? suppliers.find((s) => /printful/i.test(`${s.name ?? ""} ${s.website ?? ""}`));
}

export type TestAddress = { line1: string; line2: string; city: string; region: string; postcode: string };
export type TestOrderInput = {
  productId: string; colour: string; size: string; quantity: number;
  customerName: string; customerEmail: string; address: TestAddress;
  shippingMinor: number; idempotencyKey: string;
};

const ukPostcode = /^[A-Za-z]{1,2}\d[A-Za-z\d]?\s*\d[A-Za-z]{2}$/;

export type BuiltTestOrder =
  | { ok: true; body: Record<string, unknown>; expectedTotalMinor: number }
  | { ok: false; error: string };

/** Builds the body for POST /api/storefront/orders. Only sellable UK variants can be chosen; the price comes from the catalogue, never the form. */
export function buildHammyTestOrder(input: TestOrderInput): BuiltTestOrder {
  const product = buildHammyCatalogueSeed().products.find((p) => p.productId === input.productId);
  if (!product) return { ok: false, error: "Choose one of the five Hammy products." };
  if (!product.variants.some((v) => v.colour === input.colour && v.size === input.size)) return { ok: false, error: "That colour and size is not available." };
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > HAMMY_TEST_MAX_QUANTITY) return { ok: false, error: `Test orders take 1 to ${HAMMY_TEST_MAX_QUANTITY} items.` };
  if (!input.customerName.trim() || !input.customerEmail.includes("@")) return { ok: false, error: "Add a name and a valid email." };
  const a = input.address;
  if (!a.line1.trim() || !a.city.trim() || !ukPostcode.test(a.postcode.trim())) return { ok: false, error: "Add a full UK delivery address with a valid postcode." };
  if (!Number.isSafeInteger(input.shippingMinor) || input.shippingMinor < 0) return { ok: false, error: "The UK delivery fee has not loaded." };
  const subtotalMinor = Math.round(product.priceGbp * 100) * input.quantity;
  return {
    ok: true,
    expectedTotalMinor: subtotalMinor + input.shippingMinor,
    body: {
      store: "hammy", marketCode: "GB", customerName: input.customerName.trim(), customerEmail: input.customerEmail.trim().toLowerCase(),
      idempotencyKey: input.idempotencyKey,
      items: [{ id: product.uuid, qty: input.quantity, selectedColor: input.colour, selectedSize: input.size }],
      deliveryAddress: { line1: a.line1.trim(), line2: a.line2.trim(), city: a.city.trim(), region: a.region.trim(), postcode: a.postcode.trim().toUpperCase(), countryCode: "GB" },
      shippingMinor: input.shippingMinor, expectedSubtotalMinor: subtotalMinor,
    },
  };
}

export { hammyCatalogueUuid };
