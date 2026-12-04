/**
 * Seller plan catalogue and billing policy, expressed as DATA.
 *
 * Nothing in the entitlement or lifecycle logic names a specific plan: it only
 * reads the catalogue passed in. To change what a plan includes, change (or
 * load from the database) a catalogue object; do not add `if (plan === "pro")`
 * branches anywhere.
 *
 * Every price and limit below is a PLACEHOLDER. Values marked
 * `TODO owner decision` have not been approved and must not be shown to
 * sellers as real prices. Monthly prices are deliberately `null` until the
 * owner decides them.
 */

export const OWNER_DECISION = "TODO owner decision" as const;
export type OwnerDecisionMarker = typeof OWNER_DECISION;

/** Initial markets from the strategic blueprint. Not a hard-coded limit: add here and in MARKET_CURRENCY. */
export const BILLING_MARKETS = ["GB", "NG"] as const;
export type BillingMarket = (typeof BILLING_MARKETS)[number];
export type BillingCurrency = "GBP" | "NGN";

export const MARKET_CURRENCY: Readonly<Record<BillingMarket, BillingCurrency>> = Object.freeze({
  GB: "GBP",
  NG: "NGN",
});

export function isBillingMarket(value: unknown): value is BillingMarket {
  return typeof value === "string" && (BILLING_MARKETS as readonly string[]).includes(value);
}

export type PlanEntitlements = Readonly<{
  /** May the seller save, publish and render themes marked premium? */
  premiumThemes: boolean;
  /** Maximum catalogue products. `null` means no plan limit. */
  maxProducts: number | null;
  /** Markets the plan may sell into. */
  allowedMarkets: readonly BillingMarket[];
  /** How many of the allowed markets can be switched on at once. */
  maxEnabledMarkets: number;
  customDomain: boolean;
  /** Total admin users, including the owner. */
  teamSeats: number;
}>;

export type PlanPrice = Readonly<{
  currency: BillingCurrency;
  /** Price in minor units (pence / kobo). `null` = not decided yet. */
  monthlyMinorUnits: number | null;
  status: "decided" | OwnerDecisionMarker;
}>;

export type PlanDefinition = Readonly<{
  id: string;
  name: string;
  summary: string;
  /** `legacy` plans are honoured for existing subscribers but not offered to new sellers. */
  availability: "offered" | "legacy";
  /** Free-trial length offered when a seller starts this plan. 0 = no trial. */
  trialDays: number;
  entitlements: PlanEntitlements;
  limitsStatus: "decided" | OwnerDecisionMarker;
  prices: Readonly<Record<BillingMarket, PlanPrice>>;
}>;

export type PlanCatalogue = Readonly<{
  version: string;
  /**
   * Plan whose allowances apply while a paid subscription is in payment
   * grace, and the plan sellers are moved to when a paid plan ends.
   * Must exist, must not include premium themes.
   */
  fallbackPlanId: string;
  plans: readonly PlanDefinition[];
}>;

export type BillingPolicy = Readonly<{
  /** Days a failed renewal stays `past_due` (full access, provider retrying) before `grace`. */
  pastDueDaysBeforeGrace: number;
  /** Days of payment grace (restricted access, store stays live) before `expired`. */
  paymentGraceDays: number;
  /**
   * Days a live store keeps rendering its current published design after the
   * seller loses the entitlement it depends on (downgrade, grace or expiry).
   */
  storeGraceDays: number;
  /** Provider events older than this are rejected as stale. */
  staleEventMaxAgeHours: number;
  /** Provider events dated further in the future than this are rejected. */
  futureEventSkewMinutes: number;
  /** Standard (free) theme used for the replacement draft and render fallback. */
  fallbackFreeThemeId: string;
  status: "decided" | OwnerDecisionMarker;
}>;

const price = (currency: BillingCurrency, monthlyMinorUnits: number | null): PlanPrice =>
  Object.freeze({ currency, monthlyMinorUnits, status: monthlyMinorUnits === 0 ? "decided" : OWNER_DECISION });

/**
 * Placeholder catalogue. Prices are `null` (undecided); limits are
 * illustrative and marked TODO owner decision.
 */
export const DEFAULT_PLAN_CATALOGUE: PlanCatalogue = Object.freeze({
  version: "placeholder-2026-12",
  fallbackPlanId: "free",
  plans: Object.freeze([
    Object.freeze({
      id: "free",
      name: "Free",
      summary: "One store with the standard (free) themes and a small catalogue.",
      availability: "offered",
      trialDays: 0,
      limitsStatus: OWNER_DECISION,
      entitlements: Object.freeze({
        premiumThemes: false,
        maxProducts: 25, // TODO owner decision
        allowedMarkets: Object.freeze(["GB", "NG"] as BillingMarket[]),
        maxEnabledMarkets: 1, // TODO owner decision
        customDomain: false,
        teamSeats: 1, // TODO owner decision
      }),
      prices: Object.freeze({ GB: price("GBP", 0), NG: price("NGN", 0) }),
    }),
    Object.freeze({
      id: "growth",
      name: "Growth",
      summary: "Premium themes, a larger catalogue and both launch markets.",
      availability: "offered",
      trialDays: 14, // TODO owner decision
      limitsStatus: OWNER_DECISION,
      entitlements: Object.freeze({
        premiumThemes: true, // TODO owner decision: which paid plan includes premium themes
        maxProducts: 500, // TODO owner decision
        allowedMarkets: Object.freeze(["GB", "NG"] as BillingMarket[]),
        maxEnabledMarkets: 2,
        customDomain: true, // TODO owner decision
        teamSeats: 3, // TODO owner decision
      }),
      prices: Object.freeze({ GB: price("GBP", null), NG: price("NGN", null) }),
    }),
    Object.freeze({
      id: "pro",
      name: "Pro",
      summary: "Everything in Growth with no catalogue limit and more team seats.",
      availability: "offered",
      trialDays: 14, // TODO owner decision
      limitsStatus: OWNER_DECISION,
      entitlements: Object.freeze({
        premiumThemes: true,
        maxProducts: null,
        allowedMarkets: Object.freeze(["GB", "NG"] as BillingMarket[]),
        maxEnabledMarkets: 2,
        customDomain: true,
        teamSeats: 10, // TODO owner decision
      }),
      prices: Object.freeze({ GB: price("GBP", null), NG: price("NGN", null) }),
    }),
  ]),
});

/** Placeholder durations. All TODO owner decision. */
export const DEFAULT_BILLING_POLICY: BillingPolicy = Object.freeze({
  pastDueDaysBeforeGrace: 3,
  paymentGraceDays: 7,
  storeGraceDays: 14,
  staleEventMaxAgeHours: 72,
  futureEventSkewMinutes: 5,
  fallbackFreeThemeId: "original",
  status: OWNER_DECISION,
});

/** Exact-id lookup inside the given catalogue only. Unknown ids return undefined (callers deny). */
export function findPlan(catalogue: PlanCatalogue, planId: unknown): PlanDefinition | undefined {
  if (typeof planId !== "string" || !planId) return undefined;
  return catalogue.plans.find((plan) => plan.id === planId);
}

const isLimit = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;

/** Structural checks for a catalogue loaded from config or a database. Returns plain-language problems. */
export function validatePlanCatalogue(catalogue: PlanCatalogue): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  if (!catalogue.version) errors.push("The plan catalogue needs a version.");
  if (!catalogue.plans.length) errors.push("The plan catalogue has no plans.");
  for (const plan of catalogue.plans) {
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(plan.id)) errors.push(`Plan id "${plan.id}" is not a valid identifier.`);
    if (ids.has(plan.id)) errors.push(`Plan id "${plan.id}" is used more than once.`);
    ids.add(plan.id);
    const e = plan.entitlements;
    if (e.maxProducts !== null && !isLimit(e.maxProducts)) errors.push(`Plan "${plan.id}" has an invalid product limit.`);
    if (!isLimit(e.maxEnabledMarkets) || e.maxEnabledMarkets < 1) errors.push(`Plan "${plan.id}" must allow at least one market.`);
    if (e.maxEnabledMarkets > e.allowedMarkets.length) errors.push(`Plan "${plan.id}" allows more enabled markets than it lists.`);
    if (!isLimit(e.teamSeats) || e.teamSeats < 1) errors.push(`Plan "${plan.id}" must include at least one team seat.`);
    if (!isLimit(plan.trialDays)) errors.push(`Plan "${plan.id}" has an invalid trial length.`);
    for (const market of e.allowedMarkets) {
      if (!isBillingMarket(market)) errors.push(`Plan "${plan.id}" lists unsupported market "${market}".`);
    }
    for (const market of BILLING_MARKETS) {
      const p = plan.prices[market];
      if (!p) { errors.push(`Plan "${plan.id}" has no ${market} price entry.`); continue; }
      if (p.currency !== MARKET_CURRENCY[market]) errors.push(`Plan "${plan.id}" ${market} price must be in ${MARKET_CURRENCY[market]}.`);
      if (p.monthlyMinorUnits !== null && !isLimit(p.monthlyMinorUnits)) errors.push(`Plan "${plan.id}" ${market} price must be whole minor units.`);
      if (p.status === "decided" && p.monthlyMinorUnits === null) errors.push(`Plan "${plan.id}" ${market} price is marked decided but has no amount.`);
    }
  }
  const fallback = findPlan(catalogue, catalogue.fallbackPlanId);
  if (!fallback) errors.push("The fallback plan does not exist in the catalogue.");
  else if (fallback.entitlements.premiumThemes) errors.push("The fallback plan must not include premium themes.");
  return errors;
}

/** True when any price in the catalogue is still an owner decision. Use to keep pricing UI hidden. */
export function catalogueHasUndecidedPrices(catalogue: PlanCatalogue): boolean {
  return catalogue.plans.some((plan) => BILLING_MARKETS.some((m) => plan.prices[m]?.status !== "decided"));
}
