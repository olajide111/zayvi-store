/**
 * Compares a live supplier product's saved cost with what CJ charges now, and says what that does
 * to the margin at the price the shop charges. Pure, so it can be tested.
 *
 * When the import price in US dollars was recorded, the change is dollar to dollar. Otherwise costs are
 * compared in the market currency using the exchange rate saved in Cost settings, and part of a change
 * may be only the rate moving. Margins always use the rate saved in Cost settings.
 */
import type { MarketCostSettings } from "./cost-settings";
import { priceBreakdown, pricingInputsFor } from "./pricing";

/** A cost rise at or above this share is flagged even if the margin still looks fine. */
export const COST_RISE_ALERT_PERCENT = 5;
/** The margin below which a product is flagged. A starting point the owner can change. */
export const DEFAULT_MIN_MARGIN_PERCENT = 15;

export type WatchLevel = "ok" | "watch" | "act";

export type WatchInput = {
  /** The cost saved when the product was imported, in the market currency. */
  savedCost: number | null;
  /** What CJ charges now, in US dollars, or null when CJ sent no price. */
  liveUsdCost: number | null;
  /** The US dollar price CJ had when the product was imported, when the server recorded it. Null for older imports. */
  originalUsdCost?: number | null;
  /** True/false/null as CJ said it. */
  onSale: boolean | null;
  /** Units CJ lists, or null when unknown. */
  stockTotal: number | null;
  /** What the shop charges, in the market currency. */
  sellingPrice: number | null;
  settings: MarketCostSettings;
  currency: string;
  minMarginPercent?: number;
};

export type WatchResult = {
  level: WatchLevel;
  /** Plain-language reasons, most serious first. Empty when nothing needs attention. */
  reasons: string[];
  liveCost: number | null;
  costChangePercent: number | null;
  marginBefore: number | null;
  marginNow: number | null;
};

const round1 = (value: number) => Math.round(value * 10) / 10;

export function watchProduct(input: WatchInput): WatchResult {
  const minMargin = input.minMarginPercent ?? DEFAULT_MIN_MARGIN_PERCENT;
  const reasons: string[] = [];
  let level: WatchLevel = "ok";
  const raise = (to: WatchLevel) => {
    if (to === "act" || (to === "watch" && level === "ok")) level = to;
  };

  const rate = input.settings.usdRate;
  const liveCost = input.liveUsdCost !== null && rate && rate > 0 ? input.liveUsdCost * rate : null;

  if (input.onSale === false) {
    reasons.push("CJ no longer lists this product as available for sale.");
    raise("act");
  }
  if (input.stockTotal === 0) {
    reasons.push("CJ shows no stock for this product.");
    raise("act");
  } else if (input.stockTotal !== null && input.stockTotal > 0 && input.stockTotal < 10) {
    reasons.push(`Only ${input.stockTotal} left at CJ.`);
    raise("watch");
  }

  // Dollar to dollar when the import price was recorded, so a moving exchange rate cannot look like a cost change.
  let costChangePercent: number | null = null;
  const original = input.originalUsdCost;
  if (input.liveUsdCost !== null && typeof original === "number" && original > 0) {
    costChangePercent = round1(((input.liveUsdCost - original) / original) * 100);
  } else if (liveCost !== null && input.savedCost !== null && input.savedCost > 0) {
    costChangePercent = round1(((liveCost - input.savedCost) / input.savedCost) * 100);
  }
  if (costChangePercent !== null && costChangePercent >= COST_RISE_ALERT_PERCENT) {
    reasons.push(`CJ's cost is up ${costChangePercent}% since this product was imported.`);
    raise("watch");
  }

  let marginBefore: number | null = null;
  let marginNow: number | null = null;
  if (input.sellingPrice !== null && input.sellingPrice > 0) {
    if (input.savedCost !== null && input.savedCost > 0) {
      marginBefore = priceBreakdown(pricingInputsFor(input.settings, input.savedCost, input.currency), input.sellingPrice).marginPercent;
    }
    if (liveCost !== null) {
      marginNow = priceBreakdown(pricingInputsFor(input.settings, liveCost, input.currency), input.sellingPrice).marginPercent;
      if (marginNow <= 0) {
        reasons.unshift(`At today's CJ cost this product loses money at ${input.sellingPrice}.`);
        raise("act");
      } else if (marginNow < minMargin) {
        reasons.push(`Margin is ${marginNow}%, below your ${minMargin}% minimum.`);
        raise("watch");
      }
    }
  }
  if (liveCost === null && input.liveUsdCost !== null) {
    reasons.push("Save an exchange rate in Cost settings to compare costs.");
  }

  return { level, reasons, liveCost: liveCost === null ? null : Math.round(liveCost * 10000) / 10000, costChangePercent, marginBefore, marginNow };
}
