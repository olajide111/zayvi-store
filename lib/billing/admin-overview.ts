/**
 * Read-only data for the admin "Plans and billing" screen.
 * Pure: built from the plan catalogue, the billing policy and the enforcement
 * mode. It reads no database and no payment provider, and invents no numbers.
 */

import { billingEnforcementMode, type BillingEnforcementMode } from "./gate";
import {
  BILLING_MARKETS,
  DEFAULT_BILLING_POLICY,
  DEFAULT_PLAN_CATALOGUE,
  MARKET_CURRENCY,
  OWNER_DECISION,
  type BillingMarket,
  type BillingPolicy,
  type PlanCatalogue,
} from "./plans";

export const MODE_EXPLANATIONS: Readonly<Record<BillingEnforcementMode, string>> = Object.freeze({
  off: "Off: plan checks do not run at all. Every seller can do everything. This is the safe default.",
  shadow: "Shadow: plan checks run and are written to the server log, but nobody is ever blocked. Use it to see what would be blocked.",
  enforce: "Enforce: sellers who break their plan are blocked. Until a subscription store exists, this still behaves like shadow so nobody is locked out.",
});

export type AdminPlanPrice = Readonly<{
  market: BillingMarket;
  currency: string;
  /** `null` = no price set. */
  monthlyMinorUnits: number | null;
  /** Plain text for the screen. */
  display: string;
  /** True when a number exists but the owner has not approved it. */
  assumption: boolean;
}>;

export type AdminPlan = Readonly<{
  id: string;
  name: string;
  summary: string;
  offered: boolean;
  trialDays: number;
  premiumThemes: boolean;
  markets: readonly BillingMarket[];
  maxEnabledMarkets: number;
  /** `null` = no plan limit. */
  maxProducts: number | null;
  customDomain: boolean;
  teamSeats: number;
  limitsAreAssumptions: boolean;
  prices: readonly AdminPlanPrice[];
}>;

export type NotConnectedItem = Readonly<{ id: string; title: string; detail: string; owner: string }>;

export type AdminBillingOverview = Readonly<{
  catalogueVersion: string;
  fallbackPlanId: string;
  mode: BillingEnforcementMode;
  modeExplanation: string;
  policyIsAssumption: boolean;
  plans: readonly AdminPlan[];
  notConnected: readonly NotConnectedItem[];
}>;

export const NOT_CONNECTED: readonly NotConnectedItem[] = Object.freeze([
  { id: "subscription-store", title: "No subscription store", detail: "There is no database table that records which seller is on which plan, so no seller has a real plan yet.", owner: "Team One builds it; you approve the design." },
  { id: "provider-webhook", title: "No payment-provider webhook", detail: "Nothing receives payment events (paid, failed, cancelled) from a payment provider, so plans cannot change by themselves.", owner: "You choose the provider; Team One connects it." },
  { id: "lambda-checks", title: "No checks inside the AWS Lambdas", detail: "Plan checks exist in the website code only. The AWS back-end functions do not check plans yet.", owner: "Team One adds them." },
  { id: "prices", title: "Plan prices not set", detail: "No paid plan has a price. Free is the only plan with a decided price.", owner: "Owner decision (you)." },
]);

function priceText(market: BillingMarket, minor: number | null, status: string): { display: string; assumption: boolean } {
  if (minor === null) return { display: "Price not set (owner decision)", assumption: false };
  if (minor === 0) return { display: "Free", assumption: false };
  const major = (minor / 100).toFixed(2);
  const symbol = MARKET_CURRENCY[market] === "GBP" ? "£" : "₦";
  return { display: `${symbol}${major} per month`, assumption: status === OWNER_DECISION };
}

export function buildAdminBillingOverview(
  input: { catalogue?: PlanCatalogue; policy?: BillingPolicy; mode?: BillingEnforcementMode } = {}
): AdminBillingOverview {
  const catalogue = input.catalogue ?? DEFAULT_PLAN_CATALOGUE;
  const policy = input.policy ?? DEFAULT_BILLING_POLICY;
  const mode = input.mode ?? billingEnforcementMode();
  return {
    catalogueVersion: catalogue.version,
    fallbackPlanId: catalogue.fallbackPlanId,
    mode,
    modeExplanation: MODE_EXPLANATIONS[mode],
    policyIsAssumption: policy.status === OWNER_DECISION,
    plans: catalogue.plans.map((plan) => ({
      id: plan.id,
      name: plan.name,
      summary: plan.summary,
      offered: plan.availability === "offered",
      trialDays: plan.trialDays,
      premiumThemes: plan.entitlements.premiumThemes,
      markets: [...plan.entitlements.allowedMarkets],
      maxEnabledMarkets: plan.entitlements.maxEnabledMarkets,
      maxProducts: plan.entitlements.maxProducts,
      customDomain: plan.entitlements.customDomain,
      teamSeats: plan.entitlements.teamSeats,
      limitsAreAssumptions: plan.limitsStatus === OWNER_DECISION,
      prices: BILLING_MARKETS.map((market) => {
        const p = plan.prices[market];
        const text = priceText(market, p.monthlyMinorUnits, p.status);
        return { market, currency: p.currency, monthlyMinorUnits: p.monthlyMinorUnits, ...text };
      }),
    })),
    notConnected: NOT_CONNECTED,
  };
}
