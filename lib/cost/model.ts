/**
 * Monthly cost model for the Zayvi store. Pure and offline: it calls no
 * billing API and holds no real prices. Every price and usage figure is INPUT
 * DATA. A value of null means "owner to fill"; the model treats it as zero and
 * lists it in `missingInputs` so nobody mistakes a blank for a free service.
 *
 * Money is held in each service's billing currency and converted through the
 * exchange rates you supply, into GBP (reporting currency) and each market's
 * currency (GBP for the UK, NGN for Nigeria).
 */
import { calculatePaymentFee, round2, type CurrencyCode, type PaymentFeeRate } from "./payment-fees";

export type MarketCode = "GB" | "NG";
export const MARKET_CURRENCY: Record<MarketCode, CurrencyCode> = { GB: "GBP", NG: "NGN" };

export type ServiceCategory =
  | "hosting" | "database" | "email" | "payment_fees" | "domain" | "monitoring" | "image_processing" | "ai_api" | "other";

export type ServiceInput = {
  id: string;
  label: string;
  category: ServiceCategory;
  /** Which market this service is for, or "shared" to split by share of orders. */
  scope: MarketCode | "shared";
  billingCurrency: CurrencyCode;
  /** Flat monthly charge (plan, instance, domain per month). null = owner to fill. */
  fixedMonthly: number | null;
  /** Price per unit beyond any included units. null = owner to fill (only needed when units are used). */
  unitPrice?: number | null;
  unitLabel?: string;
  /** Units used per month regardless of orders (emails, AI calls, GB stored). */
  monthlyUnits?: number | null;
  /** Units included in the fixed price before unitPrice applies (volume mode only). */
  includedUnits?: number;
  /** Units used per order (order mode), for example 1 image resize per order. */
  unitsPerOrder?: number | null;
  /** Optional monthly budget for this service, in GBP. null/undefined = no budget set. */
  monthlyBudgetGbp?: number | null;
  /** Free text: where the owner got this price (so it can be re-checked). */
  source?: string;
};

export type MarketAssumptions = {
  enabled: boolean;
  ordersPerMonth: number | null;
  /** Average order value in the market currency. */
  averageOrderValue: number | null;
  /** Share of order value paid for the goods themselves, 0 to 1 (for example 0.6). */
  productCostRate: number | null;
  /** Delivery or other cost per order that you pay, market currency. */
  otherCostPerOrder: number | null;
  paymentRate: PaymentFeeRate;
  /** Share of payments that are cross-border, 0 to 1. */
  crossBorderShare?: number;
};

export type CostModelInput = {
  /** GBP you get for 1 USD. null = owner to fill. */
  gbpPerUsd: number | null;
  /** NGN you get for 1 GBP. null = owner to fill. */
  ngnPerGbp: number | null;
  services: ServiceInput[];
  markets: Record<MarketCode, MarketAssumptions>;
  /** Optional ceiling for total fixed + per-order running costs, in GBP. */
  totalMonthlyBudgetGbp?: number | null;
};

export type ServiceResult = {
  id: string; label: string; category: ServiceCategory; scope: MarketCode | "shared";
  monthlyCostGbp: number; budgetGbp: number | null; overBudget: boolean; overBy: number;
};

export type MarketResult = {
  market: MarketCode; currency: CurrencyCode; enabled: boolean;
  ordersPerMonth: number;
  fixedCostMonthly: number;
  variableCostMonthly: number;
  paymentFeesMonthly: number;
  totalRunningCostMonthly: number;
  /** Running cost (services and payment fees, excluding the goods) per order. */
  costPerOrder: number | null;
  paymentFeePerOrder: number;
  variableCostPerOrder: number;
  contributionPerOrder: number | null;
  breakEvenOrdersPerMonth: number | null;
  breakEvenNote: string;
  aboveBreakEven: boolean | null;
};

export type CostModelResult = {
  complete: boolean;
  missingInputs: string[];
  services: ServiceResult[];
  markets: Record<MarketCode, MarketResult>;
  totalMonthlyCostGbp: number;
  overBudgetServices: string[];
  totalOverBudget: boolean;
};

/** Convert between GBP, USD and NGN using the supplied rates. Throws if a needed rate is missing. */
export function convert(amount: number, from: CurrencyCode, to: CurrencyCode, fx: { gbpPerUsd: number | null; ngnPerGbp: number | null }): number {
  if (from === to) return amount;
  const toGbp = (value: number, currency: CurrencyCode): number => {
    if (currency === "GBP") return value;
    if (currency === "USD") {
      if (fx.gbpPerUsd === null || fx.gbpPerUsd <= 0) throw new Error("gbpPerUsd is owner to fill");
      return value * fx.gbpPerUsd;
    }
    if (fx.ngnPerGbp === null || fx.ngnPerGbp <= 0) throw new Error("ngnPerGbp is owner to fill");
    return value / fx.ngnPerGbp;
  };
  const gbp = toGbp(amount, from);
  if (to === "GBP") return gbp;
  if (to === "USD") {
    if (fx.gbpPerUsd === null || fx.gbpPerUsd <= 0) throw new Error("gbpPerUsd is owner to fill");
    return gbp / fx.gbpPerUsd;
  }
  if (fx.ngnPerGbp === null || fx.ngnPerGbp <= 0) throw new Error("ngnPerGbp is owner to fill");
  return gbp * fx.ngnPerGbp;
}

type Split = { fixedGbp: number; perOrderGbp: number };

export function computeCostModel(input: CostModelInput): CostModelResult {
  const missing = new Set<string>();
  const fx = { gbpPerUsd: input.gbpPerUsd, ngnPerGbp: input.ngnPerGbp };
  const need = (value: unknown, name: string): boolean => {
    if (value === null || value === undefined) { missing.add(name); return false; }
    return true;
  };
  const toGbp = (amount: number, currency: CurrencyCode, name: string): number => {
    if (amount === 0) return 0;
    try { return convert(amount, currency, "GBP", fx); } catch { missing.add(name); return 0; }
  };

  const codes: MarketCode[] = ["GB", "NG"];
  const enabled = codes.filter((c) => input.markets[c].enabled);
  const orders: Record<MarketCode, number> = { GB: 0, NG: 0 };
  for (const c of codes) {
    const m = input.markets[c];
    if (m.enabled && need(m.ordersPerMonth, `${c}.ordersPerMonth`)) orders[c] = Math.max(0, m.ordersPerMonth as number);
  }
  const totalOrders = orders.GB + orders.NG;
  const share = (c: MarketCode): number => {
    if (!input.markets[c].enabled) return 0;
    if (totalOrders > 0) return orders[c] / totalOrders;
    return 1 / Math.max(1, enabled.length);
  };

  const serviceResults: ServiceResult[] = [];
  const fixedByMarket: Record<MarketCode, number> = { GB: 0, NG: 0 }; // GBP
  const perOrderByMarket: Record<MarketCode, number> = { GB: 0, NG: 0 }; // GBP per order

  for (const s of input.services) {
    const unitUsed = s.monthlyUnits != null || s.unitsPerOrder != null;
    const fixedLocal = need(s.fixedMonthly, `${s.id}.fixedMonthly`) ? (s.fixedMonthly as number) : 0;
    let unitPrice = 0;
    if (unitUsed && (s.monthlyUnits ?? 0) + (s.unitsPerOrder ?? 0) > 0) unitPrice = need(s.unitPrice, `${s.id}.unitPrice`) ? (s.unitPrice as number) : 0;
    if (s.monthlyUnits === null) missing.add(`${s.id}.monthlyUnits`);
    if (s.unitsPerOrder === null) missing.add(`${s.id}.unitsPerOrder`);

    const fixedGbp = toGbp(fixedLocal, s.billingCurrency, `${s.id}.exchangeRate`);
    const volumeUnits = Math.max(0, (s.monthlyUnits ?? 0) - (s.includedUnits ?? 0));
    const volumeGbp = toGbp(volumeUnits * unitPrice, s.billingCurrency, `${s.id}.exchangeRate`);
    const perOrderGbp = toGbp((s.unitsPerOrder ?? 0) * unitPrice, s.billingCurrency, `${s.id}.exchangeRate`);
    const split: Split = { fixedGbp: fixedGbp + volumeGbp, perOrderGbp };

    let monthly = 0;
    if (s.scope === "shared") {
      for (const c of codes) {
        fixedByMarket[c] += split.fixedGbp * share(c);
        perOrderByMarket[c] += split.perOrderGbp; // same per-order cost in each market
      }
      monthly = split.fixedGbp + split.perOrderGbp * totalOrders;
    } else {
      fixedByMarket[s.scope] += split.fixedGbp;
      perOrderByMarket[s.scope] += split.perOrderGbp;
      monthly = split.fixedGbp + split.perOrderGbp * orders[s.scope];
    }
    const budget = s.monthlyBudgetGbp ?? null;
    const monthlyRounded = round2(monthly);
    serviceResults.push({
      id: s.id, label: s.label, category: s.category, scope: s.scope,
      monthlyCostGbp: monthlyRounded, budgetGbp: budget,
      overBudget: budget !== null && monthlyRounded > budget,
      overBy: budget !== null ? Math.max(0, round2(monthlyRounded - budget)) : 0,
    });
  }

  const markets = {} as Record<MarketCode, MarketResult>;
  for (const c of codes) {
    const m = input.markets[c];
    const currency = MARKET_CURRENCY[c];
    const inMarket = (gbp: number): number => {
      try { return gbp === 0 ? 0 : convert(gbp, "GBP", currency, fx); } catch { missing.add(`${c}.exchangeRate`); return 0; }
    };
    if (!m.enabled) {
      markets[c] = {
        market: c, currency, enabled: false, ordersPerMonth: 0, fixedCostMonthly: 0, variableCostMonthly: 0, paymentFeesMonthly: 0,
        totalRunningCostMonthly: 0, costPerOrder: null, paymentFeePerOrder: 0, variableCostPerOrder: 0, contributionPerOrder: null,
        breakEvenOrdersPerMonth: null, breakEvenNote: "Market not enabled.", aboveBreakEven: null,
      };
      continue;
    }
    const aov = need(m.averageOrderValue, `${c}.averageOrderValue`) ? (m.averageOrderValue as number) : 0;
    const productRate = need(m.productCostRate, `${c}.productCostRate`) ? (m.productCostRate as number) : 0;
    const otherPerOrder = need(m.otherCostPerOrder, `${c}.otherCostPerOrder`) ? (m.otherCostPerOrder as number) : 0;

    const fee = calculatePaymentFee(aov, m.paymentRate);
    const crossFee = calculatePaymentFee(aov, m.paymentRate, { crossBorder: true });
    const crossShare = Math.min(1, Math.max(0, m.crossBorderShare ?? 0));
    for (const name of fee.missing) missing.add(`${c}.paymentRate.${name}`);
    if (crossShare > 0) for (const name of crossFee.missing) missing.add(`${c}.paymentRate.${name}`);
    const feePerOrder = round2(fee.fee * (1 - crossShare) + crossFee.fee * crossShare);

    const servicePerOrder = inMarket(perOrderByMarket[c]);
    const variablePerOrder = servicePerOrder + feePerOrder; // running cost per order
    const fixedMonthly = inMarket(fixedByMarket[c]);
    const n = orders[c];
    const paymentFeesMonthly = feePerOrder * n;
    const variableMonthly = variablePerOrder * n;
    const total = fixedMonthly + variableMonthly;
    const contribution = aov * (1 - productRate) - otherPerOrder - variablePerOrder;

    let breakEven: number | null = null;
    let note: string;
    if (aov <= 0) note = "Average order value is not set (owner to fill).";
    else if (contribution <= 0) note = "Each order loses money before fixed costs, so there is no break-even. Raise prices, cut the product cost or lower fees.";
    else {
      breakEven = Math.ceil(fixedMonthly / contribution - 1e-9);
      note = fixedMonthly === 0 ? "No fixed costs entered for this market, so break-even is 0 orders." : "Orders per month needed for order profit to cover fixed monthly costs.";
    }
    markets[c] = {
      market: c, currency, enabled: true, ordersPerMonth: n,
      fixedCostMonthly: round2(fixedMonthly), variableCostMonthly: round2(variableMonthly), paymentFeesMonthly: round2(paymentFeesMonthly),
      totalRunningCostMonthly: round2(total),
      costPerOrder: n > 0 ? round2(total / n) : null,
      paymentFeePerOrder: feePerOrder, variableCostPerOrder: round2(variablePerOrder),
      contributionPerOrder: aov > 0 ? round2(contribution) : null,
      breakEvenOrdersPerMonth: breakEven, breakEvenNote: note,
      aboveBreakEven: breakEven === null ? null : n >= breakEven,
    };
  }

  // Totals: services (GBP) plus payment fees converted to GBP.
  let feesGbp = 0;
  for (const c of codes) {
    if (!markets[c].enabled) continue;
    try { feesGbp += convert(markets[c].paymentFeesMonthly, MARKET_CURRENCY[c], "GBP", fx); } catch { missing.add(`${c}.exchangeRate`); }
  }
  const totalMonthlyCostGbp = round2(serviceResults.reduce((sum, s) => sum + s.monthlyCostGbp, 0) + feesGbp);
  const budget = input.totalMonthlyBudgetGbp ?? null;
  const missingInputs = Array.from(missing).sort();
  return {
    complete: missingInputs.length === 0,
    missingInputs,
    services: serviceResults,
    markets,
    totalMonthlyCostGbp,
    overBudgetServices: serviceResults.filter((s) => s.overBudget).map((s) => s.id),
    totalOverBudget: budget !== null && totalMonthlyCostGbp > budget,
  };
}
