/**
 * Profit-per-sale calculator for one market at a time (UK GBP or Nigeria NGN).
 * Pure and offline: it stores nothing and sends nothing. Every figure is typed
 * by the owner; the payment provider rates come from PAYMENT_PROVIDER_TEMPLATES,
 * which are blank on purpose, so a rate is only used when the owner types one.
 * VAT is deliberately not included (owner decision).
 */
import { calculatePaymentFee, PAYMENT_PROVIDER_TEMPLATES, round2, type PaymentFeeRate } from "./payment-fees";
import { MARKET_CURRENCY, type MarketCode } from "./model";

export const PROFIT_MARKETS: readonly MarketCode[] = ["GB", "NG"];
export const PROFIT_PROVIDER_KEYS = Object.keys(PAYMENT_PROVIDER_TEMPLATES);

export type ProfitInput = {
  market: MarketCode;
  /** Text as typed. Empty string means "not entered". */
  sellingPrice: string;
  supplierCost: string;
  deliveryCost: string;
  providerKey: string;
  /** Fee rate typed on screen, as text. Empty string means "not entered". */
  feePercent: string;
  feeFixed: string;
};

export type ProfitResult = {
  status: "empty" | "invalid" | "ready";
  currency: "GBP" | "NGN";
  errors: string[];
  /** Plain-language list of what is still missing, for the visible notice. */
  missing: string[];
  feeRateComplete: boolean;
  fee: number | null;
  profit: number | null;
  /** Profit as a percentage of the selling price. */
  marginPercent: number | null;
  /** Lowest selling price where profit is zero, using the fee rate typed. */
  breakEvenPrice: number | null;
  breakEvenNote: string;
};

type Parsed = { value: number | null; error?: string };

function parseMoney(text: string, label: string): Parsed {
  const trimmed = text.trim();
  if (trimmed === "") return { value: null };
  const cleaned = trimmed.replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return { value: null, error: `${label} must be a number of zero or more, for example 12.50.` };
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return { value: null, error: `${label} is too large to calculate.` };
  return { value };
}

/** The rate the code supplies for this provider and market (null fields mean "not supplied"). */
export function templateRateFor(providerKey: string, market: MarketCode): PaymentFeeRate | null {
  const provider = PAYMENT_PROVIDER_TEMPLATES[providerKey];
  return provider ? provider.rates[MARKET_CURRENCY[market] as "GBP" | "NGN"] : null;
}

export function calculateProfit(input: ProfitInput): ProfitResult {
  const currency = MARKET_CURRENCY[input.market] as "GBP" | "NGN";
  const base: ProfitResult = {
    status: "empty", currency, errors: [], missing: [], feeRateComplete: false,
    fee: null, profit: null, marginPercent: null, breakEvenPrice: null, breakEvenNote: "",
  };
  if (!PROFIT_MARKETS.includes(input.market) || !PAYMENT_PROVIDER_TEMPLATES[input.providerKey]) {
    return { ...base, status: "invalid", errors: ["Choose a market and a payment provider from the lists."] };
  }
  const price = parseMoney(input.sellingPrice, "Selling price");
  const supplier = parseMoney(input.supplierCost, "Supplier cost");
  const delivery = parseMoney(input.deliveryCost, "Delivery cost");
  const pct = parseMoney(input.feePercent, "Fee percentage");
  const fixed = parseMoney(input.feeFixed, "Fixed fee");
  const errors = [price, supplier, delivery, pct, fixed].map((p) => p.error).filter((e): e is string => Boolean(e));
  if (pct.value !== null && pct.value >= 100) errors.push("Fee percentage must be below 100.");
  if (errors.length) return { ...base, status: "invalid", errors };

  const missing: string[] = [];
  if (price.value === null) missing.push("Selling price");
  if (supplier.value === null) missing.push("Supplier cost");
  if (delivery.value === null) missing.push("Delivery cost (type 0 if you pay none)");
  if (missing.length) return { ...base, status: "empty", missing };

  const rate: PaymentFeeRate = { percent: pct.value, fixed: fixed.value, crossBorderPercent: null, cap: null };
  const feeResult = calculatePaymentFee(price.value as number, rate);
  const rateMissing: string[] = [];
  if (pct.value === null) rateMissing.push("fee percentage");
  if (fixed.value === null) rateMissing.push("fixed fee per payment");

  const sellingPrice = price.value as number;
  const costs = (supplier.value as number) + (delivery.value as number);
  const profit = round2(sellingPrice - costs - feeResult.fee);
  const marginPercent = sellingPrice > 0 ? round2((profit / sellingPrice) * 100) : null;
  const percent = pct.value ?? 0;
  const breakEvenPrice = round2((costs + (fixed.value ?? 0)) / (1 - percent / 100));
  const incomplete = rateMissing.length > 0;
  return {
    ...base,
    status: "ready",
    missing: rateMissing,
    feeRateComplete: !incomplete,
    fee: feeResult.fee,
    profit,
    marginPercent,
    breakEvenPrice,
    breakEvenNote: incomplete
      ? `Break-even is shown without the ${rateMissing.join(" and ")}, so the real break-even price is higher.`
      : "At this price the sale earns nothing and loses nothing, before VAT and running costs.",
  };
}

/** Plain-language text for what the code knows about a provider's rate. */
export function rateSourceNote(providerKey: string, market: MarketCode): string {
  const rate = templateRateFor(providerKey, market);
  const suppliedByCode = rate !== null && (rate.percent !== null || rate.fixed !== null);
  return suppliedByCode
    ? "Rate supplied in PAYMENT_PROVIDER_TEMPLATES (lib/cost/payment-fees.ts)."
    : "PAYMENT_PROVIDER_TEMPLATES in lib/cost/payment-fees.ts holds no rate for this provider and market (left blank on purpose), so the rate must come from you.";
}
