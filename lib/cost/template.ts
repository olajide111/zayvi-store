/**
 * A blank starting point for the owner. Every price is null ("owner to fill").
 * Copy this, fill in real figures from each provider's own pricing page or
 * invoice, and pass it to computeCostModel. Nothing here is a real price.
 */
import type { CostModelInput, MarketAssumptions, ServiceInput } from "./model";
import { PAYMENT_PROVIDER_TEMPLATES } from "./payment-fees";

const svc = (s: Partial<ServiceInput> & Pick<ServiceInput, "id" | "label" | "category">): ServiceInput => ({
  scope: "shared", billingCurrency: "USD", fixedMonthly: null, unitPrice: null, source: "owner to fill", ...s,
});

export const COST_INPUT_TEMPLATE: CostModelInput = {
  gbpPerUsd: null,
  ngnPerGbp: null,
  totalMonthlyBudgetGbp: null,
  services: [
    svc({ id: "web-hosting", label: "Website hosting (owner to fill: plan)", category: "hosting" }),
    svc({ id: "preview-database", label: "Preview database instance (owner to fill: size and price)", category: "database" }),
    svc({ id: "live-database", label: "Live database (owner to fill)", category: "database" }),
    svc({ id: "backend-functions", label: "Backend functions and API (owner to fill)", category: "hosting" }),
    svc({ id: "email", label: "Transactional email (owner to fill: provider)", category: "email", unitLabel: "emails", monthlyUnits: null }),
    svc({ id: "domain", label: "Domain name (owner to fill: yearly price / 12)", category: "domain", billingCurrency: "GBP" }),
    svc({ id: "monitoring", label: "Monitoring and alarms (owner to fill)", category: "monitoring" }),
    svc({ id: "image-processing", label: "Image storage and resizing (owner to fill)", category: "image_processing", unitLabel: "images", unitsPerOrder: null }),
    svc({ id: "ai-usage", label: "AI and API usage (owner to fill)", category: "ai_api", unitLabel: "calls", monthlyUnits: null }),
  ],
  markets: {
    GB: market(),
    NG: market(),
  },
};

function market(): MarketAssumptions {
  return {
    enabled: true,
    ordersPerMonth: null,
    averageOrderValue: null,
    productCostRate: null,
    otherCostPerOrder: null,
    paymentRate: { ...PAYMENT_PROVIDER_TEMPLATES.stripe.rates.GBP },
  };
}
