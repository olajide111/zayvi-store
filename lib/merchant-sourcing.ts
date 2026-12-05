import { parseMerchantCheckoutProduct as uuid } from "./merchant-first-product";

export type SourceMarket = "GB" | "NG";
export type SourceOffer = {
  candidateId: string;
  name: string;
  category: string;
  supplier: string;
  landedMinor: number;
  minimumUnits: number;
  leadDays: number;
  terms: string;
};
export type SourceRequest = {
  id: string;
  product: string;
  details: string;
  market: SourceMarket;
  budgetMinor: number;
  status: "requested" | "offered" | "declined" | "accepted" | "closed";
  offer: SourceOffer | null;
  reviewNote: string | null;
  draftId: string | null;
};
export type SellerSourceCommand =
  | { action: "request"; id: string; product: string; details: string; market: SourceMarket; budgetMinor: number }
  | { action: "accept"; id: string; price: string }
  | { action: "close"; id: string };
export type StaffSourceCommand =
  | { action: "list"; page?: number }
  | { action: "read"; id: string }
  | { action: "offer"; id: string; offer: SourceOffer }
  | { action: "decline"; id: string; note: string };

export function sourceMoney(value: unknown) {
  if (typeof value !== "string" || !/^\d{1,8}(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0")) || null;
}

export function sourceCurrency(market: SourceMarket, minor: number) {
  return new Intl.NumberFormat(market === "GB" ? "en-GB" : "en-NG", {
    style: "currency", currency: market === "GB" ? "GBP" : "NGN",
  }).format(minor / 100);
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function clean(value: unknown, maximum: number, allowEmpty = false) {
  if (typeof value !== "string" || value.length > maximum || value.includes("\0")) return null;
  return value.trim() || (allowEmpty ? "" : null);
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

export function parseSellerSourceCommand(value: unknown): SellerSourceCommand | null {
  const input = object(value);
  const id = uuid(input.id);
  if (!id) return null;
  if (input.action === "close") return { action: "close", id };
  if (input.action === "accept") {
    const price = sourceMoney(input.price);
    return price ? { action: "accept", id, price: (price / 100).toFixed(2) } : null;
  }
  const product = clean(input.product, 120);
  const details = clean(input.details, 1000, true);
  if (input.action !== "request" || !product || details === null ||
      (input.market !== "GB" && input.market !== "NG") || !integer(input.budgetMinor, 1, 9_999_999_999)) return null;
  return { action: "request", id, product, details, market: input.market, budgetMinor: input.budgetMinor };
}

function parseOffer(value: unknown): SourceOffer | null {
  const input = object(value);
  const candidateId = uuid(input.candidateId);
  const name = clean(input.name, 120);
  const category = clean(input.category, 64, true);
  const supplier = clean(input.supplier, 160);
  const terms = clean(input.terms, 1000);
  if (!candidateId || !name || category === null || !supplier || !terms ||
      !integer(input.landedMinor, 1, 9_999_999_999) || !integer(input.minimumUnits, 1, 1_000_000) ||
      !integer(input.leadDays, 0, 365)) return null;
  return { candidateId, name, category, supplier, terms, landedMinor: input.landedMinor, minimumUnits: input.minimumUnits, leadDays: input.leadDays };
}

export function parseStaffSourceCommand(value: unknown): StaffSourceCommand | null {
  const input = object(value);
  if (input.action === "list") {
    const page = input.page ?? 1;
    return integer(page, 1, 10_000) ? { action: "list", page } : null;
  }
  const id = uuid(input.id);
  if (!id) return null;
  if (input.action === "read") return { action: "read", id };
  if (input.action === "decline") {
    const note = clean(input.note, 1000);
    return note ? { action: "decline", id, note } : null;
  }
  const offer = parseOffer(input.offer);
  return input.action === "offer" && offer ? { action: "offer", id, offer } : null;
}

export const sourcingPageSize = 8;

export function sourcingPage(value: unknown) {
  const page = typeof value === "string" && /^\d{1,5}$/.test(value) ? Number(value) : value;
  return integer(page, 1, 10_000) ? page : 1;
}
