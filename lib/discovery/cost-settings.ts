/**
 * Per-market cost settings used to estimate a margin for discovery candidates.
 *
 * Pending candidates have no customer price yet (the owner sets it on approval),
 * so the margin needs three owner assumptions per market: a planned price as a
 * multiple of the supplier cost, what delivery and packing cost per order, and the
 * payment provider's fee. A saved exchange rate (USD to the market currency) is kept
 * with them so the CJ search page does not need it typed every time.
 *
 * Everything here is INPUT DATA from the owner. No real rates are held in code.
 * VAT, customs duty, import tax, marketing and returns are not included, so the
 * margin is a best case and says so in the ranking explanation.
 */
import { isDiscoveryMarket, marketCurrency, type DiscoveryMarket, type MarketContext } from "./types";

export type MarketCostSettings = {
  /** Planned customer price = supplier unit cost x this number. For example 2.5. */
  priceMultiplier: number;
  /** Shipping you pay per order to reach the customer, in the market currency. */
  shippingPerOrder: number;
  /** Packing and handling per order, in the market currency. */
  fulfilmentPerOrder: number;
  /** Payment provider percentage, for example 2.9 means 2.9%. */
  paymentFeePercent: number;
  /** Payment provider flat fee per order, in the market currency. */
  paymentFixedFee: number;
  /** Saved exchange rate: market currency per 1 US dollar. null = not saved. */
  usdRate: number | null;
  /**
   * VAT or sales tax included in the customer's price, as a percentage (for example 20).
   * Left 0 until the owner's accountant confirms it. Used only by the approve pop-up.
   */
  vatPercent?: number;
  /** Refunds and returns as a share of the price, in percent. Missing = 0 (not counted). */
  returnsPercent?: number;
  /** Fee a selling platform takes, in percent. Missing = 0. */
  platformFeePercent?: number;
  /** Advertising spend per sale in the market currency. Missing = 0. */
  adCostPerOrder?: number;
  /** TikTok rule markup: price = TikTok posted price x this. Missing = 1.25. */
  tiktokMarkup?: number;
};

export type CostSettings = Partial<Record<DiscoveryMarket, MarketCostSettings>>;

export const COST_SETTINGS_STORAGE_KEY = "zayvi.admin.costSettings.v1";

export const EMPTY_MARKET_COST_SETTINGS: MarketCostSettings = {
  priceMultiplier: 0,
  shippingPerOrder: 0,
  fulfilmentPerOrder: 0,
  paymentFeePercent: 0,
  paymentFixedFee: 0,
  usdRate: null,
};

export type ParsedCostSettings = { ok: true; settings: CostSettings } | { ok: false; error: string };

function numberIn(value: unknown, name: string, min: number, max: number, errors: string[], required = true): number | null {
  if (value === null || value === undefined || value === "") {
    if (required) errors.push(`${name} is required.`);
    return null;
  }
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    errors.push(`${name} must be a number from ${min} to ${max}.`);
    return null;
  }
  return number;
}

/** Validates untrusted input (a request body or saved browser data). Never throws. */
export function parseCostSettings(input: unknown): ParsedCostSettings {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Cost settings must be an object." };
  const settings: CostSettings = {};
  const errors: string[] = [];
  for (const [market, raw] of Object.entries(input as Record<string, unknown>)) {
    if (!isDiscoveryMarket(market)) {
      errors.push(`"${market}" is not a market (use GB or NG).`);
      continue;
    }
    if (!raw || typeof raw !== "object") {
      errors.push(`${market} settings must be an object.`);
      continue;
    }
    const row = raw as Record<string, unknown>;
    const before = errors.length;
    const priceMultiplier = numberIn(row.priceMultiplier, `${market} price multiplier`, 1, 50, errors);
    const shippingPerOrder = numberIn(row.shippingPerOrder, `${market} shipping per order`, 0, 1_000_000, errors);
    const fulfilmentPerOrder = numberIn(row.fulfilmentPerOrder, `${market} packing per order`, 0, 1_000_000, errors);
    const paymentFeePercent = numberIn(row.paymentFeePercent, `${market} payment fee percent`, 0, 30, errors);
    const paymentFixedFee = numberIn(row.paymentFixedFee, `${market} payment flat fee`, 0, 100_000, errors);
    const usdRate = numberIn(row.usdRate, `${market} exchange rate`, 0.000001, 1_000_000, errors, false);
    const vatPercent = numberIn(row.vatPercent, `${market} VAT rate`, 0, 40, errors, false);
    const returnsPercent = numberIn(row.returnsPercent, `${market} returns allowance`, 0, 60, errors, false);
    const platformFeePercent = numberIn(row.platformFeePercent, `${market} platform fee`, 0, 40, errors, false);
    const adCostPerOrder = numberIn(row.adCostPerOrder, `${market} advertising per sale`, 0, 100_000, errors, false);
    const tiktokMarkup = numberIn(row.tiktokMarkup, `${market} TikTok markup`, 1, 5, errors, false);
    if (errors.length > before) continue;
    settings[market] = {
      priceMultiplier: priceMultiplier as number,
      shippingPerOrder: shippingPerOrder as number,
      fulfilmentPerOrder: fulfilmentPerOrder as number,
      paymentFeePercent: paymentFeePercent as number,
      paymentFixedFee: paymentFixedFee as number,
      usdRate,
      vatPercent: vatPercent ?? 0,
      returnsPercent: returnsPercent ?? 0,
      platformFeePercent: platformFeePercent ?? 0,
      adCostPerOrder: adCostPerOrder ?? 0,
      tiktokMarkup: tiktokMarkup ?? 1.25,
    };
  }
  return errors.length ? { ok: false, error: errors.join(" ") } : { ok: true, settings };
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * Margin inputs for one candidate in one market, or undefined when there is nothing
 * to calculate from (no saved settings, no multiplier, or no supplier cost). Undefined
 * keeps the margin factor "not scored" rather than guessing.
 */
export function marketContextFromSettings(
  settings: MarketCostSettings | undefined,
  market: DiscoveryMarket,
  unitCost: number | null,
): MarketContext | undefined {
  if (!settings || settings.priceMultiplier < 1 || unitCost === null || !Number.isFinite(unitCost) || unitCost <= 0) return undefined;
  const customerPrice = round2(unitCost * settings.priceMultiplier);
  return {
    economics: {
      currency: marketCurrency(market),
      inputs: {
        customerPrice,
        salesTaxRate: 0,
        priceIncludesSalesTax: false,
        sellerCollectsSalesTax: false,
        supplierUnitCost: unitCost,
        inboundShipping: settings.shippingPerOrder,
        customsDuty: 0,
        importTax: 0,
        fulfilmentAndPackaging: settings.fulfilmentPerOrder,
        paymentFeeRate: settings.paymentFeePercent / 100,
        paymentFixedFee: settings.paymentFixedFee,
        platformFeeRate: (settings.platformFeePercent ?? 0) / 100,
        marketingCostPerOrder: settings.adCostPerOrder ?? 0,
        returnsAllowance: round2((customerPrice * (settings.returnsPercent ?? 0)) / 100),
      },
    },
  };
}

/** Lowest known supplier cost for the candidate in this market, or null. */
export function lowestUnitCost(offers: Array<{ unitCost?: number | null }>): number | null {
  const costs = offers.map((offer) => offer.unitCost).filter((cost): cost is number => typeof cost === "number" && Number.isFinite(cost) && cost > 0);
  return costs.length ? Math.min(...costs) : null;
}
