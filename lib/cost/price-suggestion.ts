/**
 * Suggests a selling price from a target margin, and applies the TikTok rule (price = TikTok posted price x 1.25,
 * supplier cost must be below the posted price). Pure and offline; nothing is saved or sent. Margin means profit
 * as a share of the selling price after supplier cost, delivery and the payment fee. VAT is not included.
 */
import { round2 } from "./payment-fees";

export const TIKTOK_MARKUP = 1.25;

export type PriceSuggestionInput = {
  supplierCost: string;
  deliveryCost: string;
  feePercent: string;
  feeFixed: string;
  targetMarginPercent: string;
  /** Optional. Empty means the product is not from TikTok. */
  tiktokPostedPrice: string;
};

export type PriceSuggestion = {
  status: "empty" | "invalid" | "ready";
  errors: string[];
  missing: string[];
  /** Lowest price (rounded up to the penny) that reaches the target margin. */
  suggestedPrice: number | null;
  /** Posted price x 1.25, when a TikTok price was typed. */
  tiktokPrice: number | null;
  /** Margin at the TikTok price, or null. */
  tiktokMarginPercent: number | null;
  warnings: string[];
};

function money(text: string, label: string): { value: number | null; error?: string } {
  const t = text.trim().replace(/,/g, "");
  if (t === "") return { value: null };
  if (!/^\d+(\.\d+)?$/.test(t) || !Number.isFinite(Number(t))) return { value: null, error: `${label} must be a number of zero or more, for example 12.50.` };
  return { value: Number(t) };
}

const ceilPenny = (n: number) => Math.ceil(n * 100 - 1e-9) / 100;

export function suggestPrice(input: PriceSuggestionInput): PriceSuggestion {
  const base: PriceSuggestion = { status: "empty", errors: [], missing: [], suggestedPrice: null, tiktokPrice: null, tiktokMarginPercent: null, warnings: [] };
  const supplier = money(input.supplierCost, "Supplier cost");
  const delivery = money(input.deliveryCost, "Delivery cost");
  const pct = money(input.feePercent, "Fee percentage");
  const fixed = money(input.feeFixed, "Fixed fee");
  const margin = money(input.targetMarginPercent, "Target margin");
  const posted = money(input.tiktokPostedPrice, "TikTok posted price");
  const errors = [supplier, delivery, pct, fixed, margin, posted].map((p) => p.error).filter((e): e is string => Boolean(e));
  if (pct.value !== null && pct.value >= 100) errors.push("Fee percentage must be below 100.");
  if (margin.value !== null && margin.value >= 100) errors.push("Target margin must be below 100.");
  if (errors.length) return { ...base, status: "invalid", errors };

  const missing: string[] = [];
  if (supplier.value === null) missing.push("Supplier cost");
  if (delivery.value === null) missing.push("Delivery cost (type 0 if you pay none)");
  if (margin.value === null) missing.push("Target margin");
  if (missing.length) return { ...base, missing };

  const costs = (supplier.value as number) + (delivery.value as number) + (fixed.value ?? 0);
  const rate = (pct.value ?? 0) / 100;
  const target = (margin.value as number) / 100;
  const denominator = 1 - rate - target;
  const warnings: string[] = [];
  if (pct.value === null || fixed.value === null) warnings.push("The payment fee is not fully entered, so the price is lower than it should be. Enter the provider's real rate.");
  if (denominator <= 0) {
    return { ...base, status: "invalid", errors: ["The fee percentage and target margin add up to 100% or more, so no price can reach that margin."] };
  }
  const suggestedPrice = ceilPenny(costs / denominator);

  let tiktokPrice: number | null = null;
  let tiktokMarginPercent: number | null = null;
  if (posted.value !== null) {
    if ((supplier.value as number) >= posted.value) warnings.push("Supplier cost is not below the TikTok posted price, so this product breaks the pricing rule. Do not list it.");
    tiktokPrice = round2(posted.value * TIKTOK_MARKUP);
    if (tiktokPrice > 0) {
      const profit = tiktokPrice - costs - rate * tiktokPrice;
      tiktokMarginPercent = round2((profit / tiktokPrice) * 100);
    }
    if (tiktokPrice < suggestedPrice) warnings.push(`At the TikTok rule price the margin is ${tiktokMarginPercent}%, below your ${margin.value}% target. Find a cheaper supplier or accept the lower margin.`);
  }
  return { ...base, status: "ready", suggestedPrice, tiktokPrice, tiktokMarginPercent, warnings };
}
