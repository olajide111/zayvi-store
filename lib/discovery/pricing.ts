/**
 * Price and profit arithmetic for the approve step. Pure, so it can be tested.
 *
 * What the owner keeps from one sale at a given price:
 *   profit = price - supplier cost - shipping - packing - payment fee
 *   payment fee = price x fee% + flat fee
 * When a VAT rate is set (after the owner's accountant confirms it) the customer's price is
 * taken to include VAT, and the VAT part is taken off before profit. With no rate it is 0.
 * Returns, platform fee and advertising are included only when the owner sets them in Cost settings (otherwise 0). Customs duty and import tax are NOT included, so this is a best case. The three questions it answers, any of which the owner can start from:
 *   "I charge X: what do I keep?"  "I want to keep Y: what do I charge?"  "I want Z%: what do I charge?"
 */
import type { MarketCostSettings } from "./cost-settings";

export type PricingInputs = {
  cost: number;
  shipping: number;
  packing: number;
  feePercent: number;
  fixedFee: number;
  /** VAT included in the customer's price, in percent. 0 = none. */
  vatPercent?: number;
  /** Decimal places a price is rounded to: 2 for pounds, 0 for naira. */
  decimals: number;
  /** Refunds and returns, as a share of the price (percent). 0 or missing = not counted. */
  returnsPercent?: number;
  /** Fee the selling platform takes, as a share of the price (percent). 0 or missing = none. */
  platformFeePercent?: number;
  /** Advertising spend per sale, in the market currency. 0 or missing = none. */
  adCostPerOrder?: number;
};

export type PriceBreakdown = {
  price: number;
  cost: number;
  shipping: number;
  packing: number;
  paymentFee: number;
  /** VAT included in the price, paid on to the tax authority. 0 when no rate is set. */
  vat: number;
  profit: number;
  /** Profit as a percentage of the price. */
  marginPercent: number;
  /** Returns allowance, platform fee and advertising per sale combined. 0 when none are set. */
  otherCosts: number;
  /** Lowest price that does not lose money, or null when fees alone eat the whole price. */
  breakEven: number | null;
};

export function pricingInputsFor(settings: MarketCostSettings, cost: number, currency: string): PricingInputs {
  return {
    cost,
    shipping: settings.shippingPerOrder,
    packing: settings.fulfilmentPerOrder,
    feePercent: settings.paymentFeePercent,
    fixedFee: settings.paymentFixedFee,
    vatPercent: settings.vatPercent ?? 0,
    decimals: currency === "NGN" ? 0 : 2,
    returnsPercent: settings.returnsPercent ?? 0,
    platformFeePercent: settings.platformFeePercent ?? 0,
    adCostPerOrder: settings.adCostPerOrder ?? 0,
  };
}

const roundTo = (value: number, decimals: number) => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
};
/** Rounds UP, so a target profit or margin is met rather than missed by a fraction of a penny. */
const ceilTo = (value: number, decimals: number) => {
  const factor = 10 ** decimals;
  return Math.ceil(value * factor - 1e-9) / factor;
};

function fixedCosts(inputs: PricingInputs) {
  return inputs.cost + inputs.shipping + inputs.packing + inputs.fixedFee + (inputs.adCostPerOrder ?? 0);
}

/** Share of the customer's price left after VAT and the percentage fee (before any profit). */
function keepShare(inputs: PricingInputs) {
  return 1 / (1 + (inputs.vatPercent ?? 0) / 100) - (inputs.feePercent + (inputs.returnsPercent ?? 0) + (inputs.platformFeePercent ?? 0)) / 100;
}

export function priceBreakdown(inputs: PricingInputs, price: number): PriceBreakdown {
  const paymentFee = (price * inputs.feePercent) / 100 + inputs.fixedFee;
  const vat = price - price / (1 + (inputs.vatPercent ?? 0) / 100);
  const otherCosts = (price * ((inputs.returnsPercent ?? 0) + (inputs.platformFeePercent ?? 0))) / 100 + (inputs.adCostPerOrder ?? 0);
  const profit = price - vat - inputs.cost - inputs.shipping - inputs.packing - paymentFee - otherCosts;
  const keep = keepShare(inputs);
  return {
    price: roundTo(price, 2),
    cost: roundTo(inputs.cost, 2),
    shipping: roundTo(inputs.shipping, 2),
    packing: roundTo(inputs.packing, 2),
    paymentFee: roundTo(paymentFee, 2),
    vat: roundTo(vat, 2),
    otherCosts: roundTo(otherCosts, 2),
    profit: roundTo(profit, 2),
    marginPercent: price > 0 ? roundTo((profit / price) * 100, 1) : 0,
    breakEven: keep > 0 ? ceilTo(fixedCosts(inputs) / keep, inputs.decimals) : null,
  };
}

/** The price that leaves exactly this profit per sale (rounded up). Null if it cannot be reached. */
export function priceForProfit(inputs: PricingInputs, profit: number): number | null {
  const keep = keepShare(inputs);
  if (!Number.isFinite(profit) || keep <= 0) return null;
  return ceilTo((profit + fixedCosts(inputs)) / keep, inputs.decimals);
}

/** The price that gives this margin (profit as % of price), rounded up. Null if it cannot be reached. */
export function priceForMargin(inputs: PricingInputs, marginPercent: number): number | null {
  const keep = keepShare(inputs) - marginPercent / 100;
  if (!Number.isFinite(marginPercent) || marginPercent < 0 || keep <= 0) return null;
  return ceilTo(fixedCosts(inputs) / keep, inputs.decimals);
}

/** The TikTok pricing rule: sell at the TikTok posted price times a markup (default 1.25). Not a currency conversion. */
export const DEFAULT_TIKTOK_MARKUP = 1.25;

export function tiktokRulePrice(postedPrice: number, markup: number, decimals: number): number | null {
  if (!Number.isFinite(postedPrice) || postedPrice <= 0 || !Number.isFinite(markup) || markup < 1) return null;
  return ceilTo(postedPrice * markup, decimals);
}

/** Plain-language problems with a TikTok-sourced product, or an empty list when the rule is met. */
export function tiktokRuleProblems(postedPrice: number, supplierCost: number): string[] {
  if (!Number.isFinite(postedPrice) || postedPrice <= 0 || !Number.isFinite(supplierCost)) return [];
  return supplierCost >= postedPrice ? ["Supplier cost is not below the TikTok posted price, so this product breaks your pricing rule. Do not list it."] : [];
}
