/**
 * Stable reason codes and plain-language messages for billing decisions.
 * Codes are part of the API contract: add new ones, never rename existing ones.
 * Messages are safe to show to the seller (no internal ids or other tenants' data).
 */

export const BILLING_DENIAL_MESSAGES = Object.freeze({
  MISSING_TENANT_CONTEXT: "We could not confirm which business this request is for. Sign in again and retry.",
  TENANT_MISMATCH: "This item belongs to a different business account.",
  MISSING_SUBSCRIPTION: "This store has no plan yet. Choose a plan to continue.",
  UNKNOWN_PLAN: "Your plan could not be confirmed. Contact support before making changes.",
  TRIAL_EXPIRED: "Your free trial has ended. Choose a plan to continue.",
  SUBSCRIPTION_EXPIRED: "Your plan has ended. Choose a plan to continue.",
  INVALID_CLOCK: "The request time could not be confirmed. Try again.",
  INVALID_INPUT: "Some details in this request are missing or invalid.",
  UNKNOWN_THEME: "This theme is not available.",
  THEME_REVIEW_ONLY: "This design is a preview for review only and cannot be used on a store yet.",
  PREMIUM_THEME_NOT_IN_PLAN: "This is a premium theme. Your current plan includes the standard themes only.",
  PREMIUM_BLOCKED_DURING_GRACE: "A payment is overdue, so premium themes cannot be saved or published until it is resolved.",
  UNSUPPORTED_MARKET: "This market is not supported yet.",
  MARKET_NOT_IN_PLAN: "Your current plan does not include this market.",
  MARKET_LIMIT_REACHED: "Your current plan allows fewer selling markets. Switch one off or change plan.",
  NO_MARKET_SELECTED: "Choose at least one market to publish to.",
  PRODUCT_LIMIT_REACHED: "You have reached the product limit for your current plan.",
  CUSTOM_DOMAIN_NOT_IN_PLAN: "Custom domains are not included in your current plan.",
  TEAM_SEAT_LIMIT_REACHED: "All team seats on your current plan are in use.",
});

export type BillingDenialCode = keyof typeof BILLING_DENIAL_MESSAGES;

export type BillingDenied = Readonly<{ allowed: false; code: BillingDenialCode; message: string }>;
export type BillingAllowed = Readonly<{ allowed: true }>;
export type BillingDecision = BillingAllowed | BillingDenied;

export const ALLOWED: BillingAllowed = Object.freeze({ allowed: true });

export function deny(code: BillingDenialCode): BillingDenied {
  return Object.freeze({ allowed: false, code, message: BILLING_DENIAL_MESSAGES[code] });
}
