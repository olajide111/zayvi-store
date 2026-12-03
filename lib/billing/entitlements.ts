/**
 * Server-side entitlement checks. Pure and synchronous.
 *
 * Call these from trusted server code AFTER the tenant has been resolved by
 * withAuthorisedTenant / withAuthorisedStore. `subject.tenantId` must come
 * from that verified context, and `subject.subscription` must be loaded by
 * tenant id on the server. Nothing here trusts browser input.
 *
 * Default is DENY: missing tenant context, missing subscription, unknown plan,
 * expired trial, expired/lapsed plan, invalid clock or tenant mismatch all
 * return a denial with a stable code and a plain-language message.
 */

import { ALLOWED, deny, type BillingDecision, type BillingDenied } from "./decisions";
import {
  findPlan,
  isBillingMarket,
  type BillingPolicy,
  type PlanCatalogue,
  type PlanDefinition,
  type PlanEntitlements,
} from "./plans";
import { advanceSubscriptionClock, type Subscription } from "./subscription";
import type { ThemeTierResolver } from "./theme-tiers";
import { parseInstant } from "./time";

export type BillingSubject = Readonly<{
  /** Tenant id from the verified server-side request context. */
  tenantId: string;
  /** Subscription loaded on the server for that tenant (null when none exists). */
  subscription: Subscription | null | undefined;
  catalogue: PlanCatalogue;
  policy: BillingPolicy;
  /** Server clock, ISO-8601 UTC. */
  now: string;
}>;

export type EntitlementSnapshot = Readonly<{
  /** `full`: the plan's own allowances. `restricted`: payment grace, fallback plan allowances only. */
  access: "full" | "restricted";
  plan: PlanDefinition;
  entitlements: PlanEntitlements;
  /** Subscription with any passed deadlines applied (not saved). */
  subscription: Subscription;
}>;

export type EntitlementResolution = Readonly<{ allowed: true; snapshot: EntitlementSnapshot }> | BillingDenied;

function sameTenant(a: unknown, b: unknown): boolean {
  return typeof a === "string" && typeof b === "string" && a.length > 0 && a === b;
}

/** Work out what the tenant may do right now. Every other check starts here. */
export function resolveEntitlements(subject: BillingSubject): EntitlementResolution {
  if (typeof subject.tenantId !== "string" || !subject.tenantId.trim()) return deny("MISSING_TENANT_CONTEXT");
  if (parseInstant(subject.now) === null) return deny("INVALID_CLOCK");
  const stored = subject.subscription;
  if (!stored) return deny("MISSING_SUBSCRIPTION");
  if (!sameTenant(stored.tenantId, subject.tenantId)) return deny("TENANT_MISMATCH");
  if (!findPlan(subject.catalogue, stored.planId)) return deny("UNKNOWN_PLAN");

  const subscription = advanceSubscriptionClock(stored, subject.now, { catalogue: subject.catalogue, policy: subject.policy });
  const plan = findPlan(subject.catalogue, subscription.planId);
  if (!plan) return deny("UNKNOWN_PLAN");

  switch (subscription.status) {
    case "trialing":
    case "active":
    case "past_due":
    case "cancelled":
      return Object.freeze({ allowed: true, snapshot: Object.freeze({ access: "full", plan, entitlements: plan.entitlements, subscription }) });
    case "grace": {
      const fallback = findPlan(subject.catalogue, subject.catalogue.fallbackPlanId);
      if (!fallback || fallback.entitlements.premiumThemes) return deny("UNKNOWN_PLAN");
      return Object.freeze({ allowed: true, snapshot: Object.freeze({ access: "restricted", plan, entitlements: fallback.entitlements, subscription }) });
    }
    case "expired": {
      const endedFromTrial = subscription.audit[subscription.audit.length - 1]?.from?.status === "trialing";
      return deny(endedFromTrial ? "TRIAL_EXPIRED" : "SUBSCRIPTION_EXPIRED");
    }
    default:
      return deny("UNKNOWN_PLAN");
  }
}

function themeDecision(snapshot: EntitlementSnapshot, themeId: string, tiers: ThemeTierResolver): BillingDecision {
  const tier = typeof themeId === "string" ? tiers(themeId) : undefined;
  if (!tier) return deny("UNKNOWN_THEME");
  if (tier === "review-only") return deny("THEME_REVIEW_ONLY");
  if (tier === "premium" && !snapshot.entitlements.premiumThemes) {
    return deny(snapshot.access === "restricted" && snapshot.plan.entitlements.premiumThemes ? "PREMIUM_BLOCKED_DURING_GRACE" : "PREMIUM_THEME_NOT_IN_PLAN");
  }
  return ALLOWED;
}

/** May this tenant use (save or publish) this theme? */
export function canUseTheme(subject: BillingSubject, themeId: string, tiers: ThemeTierResolver): BillingDecision {
  const resolved = resolveEntitlements(subject);
  if (!resolved.allowed) return resolved;
  return themeDecision(resolved.snapshot, themeId, tiers);
}

export type ThemeDraftRef = Readonly<{ tenantId: string; themeId: string }>;

/** Draft save (theme studio "Save design"). */
export function canSaveThemeDraft(subject: BillingSubject, draft: ThemeDraftRef, tiers: ThemeTierResolver): BillingDecision {
  if (!sameTenant(draft?.tenantId, subject.tenantId)) return deny("TENANT_MISMATCH");
  return canUseTheme(subject, draft.themeId, tiers);
}

export type PublishCandidate = Readonly<{
  tenantId: string;
  themeId: string;
  /** Markets the published store will sell into. */
  markets: readonly string[];
  /** Products that will be live after publishing. */
  productCount: number;
}>;

/** Publish / release. Checks theme, markets and catalogue size against the plan. */
export function canPublish(subject: BillingSubject, draft: PublishCandidate, tiers: ThemeTierResolver): BillingDecision {
  if (!draft || !sameTenant(draft.tenantId, subject.tenantId)) return deny("TENANT_MISMATCH");
  const resolved = resolveEntitlements(subject);
  if (!resolved.allowed) return resolved;
  const theme = themeDecision(resolved.snapshot, draft.themeId, tiers);
  if (!theme.allowed) return theme;
  if (!Array.isArray(draft.markets) || !Number.isSafeInteger(draft.productCount) || draft.productCount < 0) return deny("INVALID_INPUT");
  const markets = [...new Set(draft.markets)];
  if (!markets.length) return deny("NO_MARKET_SELECTED");
  const e = resolved.snapshot.entitlements;
  for (const market of markets) {
    if (!isBillingMarket(market)) return deny("UNSUPPORTED_MARKET");
    if (!e.allowedMarkets.includes(market)) return deny("MARKET_NOT_IN_PLAN");
  }
  if (markets.length > e.maxEnabledMarkets) return deny("MARKET_LIMIT_REACHED");
  if (e.maxProducts !== null && draft.productCount > e.maxProducts) return deny("PRODUCT_LIMIT_REACHED");
  return ALLOWED;
}

/** Switching on a selling market. `currentlyEnabled` must be read from the server, not the form. */
export function canEnableMarket(subject: BillingSubject, market: string, currentlyEnabled: readonly string[]): BillingDecision {
  const resolved = resolveEntitlements(subject);
  if (!resolved.allowed) return resolved;
  if (!isBillingMarket(market)) return deny("UNSUPPORTED_MARKET");
  const e = resolved.snapshot.entitlements;
  if (!e.allowedMarkets.includes(market)) return deny("MARKET_NOT_IN_PLAN");
  if (!Array.isArray(currentlyEnabled)) return deny("INVALID_INPUT");
  const enabled = new Set(currentlyEnabled);
  if (enabled.has(market)) return ALLOWED;
  if (enabled.size + 1 > e.maxEnabledMarkets) return deny("MARKET_LIMIT_REACHED");
  return ALLOWED;
}

/** Adding one product. `currentProductCount` must be counted on the server for this tenant/store. */
export function canAddProduct(subject: BillingSubject, currentProductCount: number): BillingDecision {
  const resolved = resolveEntitlements(subject);
  if (!resolved.allowed) return resolved;
  if (!Number.isSafeInteger(currentProductCount) || currentProductCount < 0) return deny("INVALID_INPUT");
  const max = resolved.snapshot.entitlements.maxProducts;
  if (max !== null && currentProductCount + 1 > max) return deny("PRODUCT_LIMIT_REACHED");
  return ALLOWED;
}

export function canUseCustomDomain(subject: BillingSubject): BillingDecision {
  const resolved = resolveEntitlements(subject);
  if (!resolved.allowed) return resolved;
  return resolved.snapshot.entitlements.customDomain ? ALLOWED : deny("CUSTOM_DOMAIN_NOT_IN_PLAN");
}

export function canAddTeamSeat(subject: BillingSubject, currentSeatCount: number): BillingDecision {
  const resolved = resolveEntitlements(subject);
  if (!resolved.allowed) return resolved;
  if (!Number.isSafeInteger(currentSeatCount) || currentSeatCount < 0) return deny("INVALID_INPUT");
  return currentSeatCount + 1 > resolved.snapshot.entitlements.teamSeats ? deny("TEAM_SEAT_LIMIT_REACHED") : ALLOWED;
}

export type PublishedRelease = Readonly<{
  tenantId: string;
  themeId: string;
  /** When this design went live (ISO-8601 UTC). */
  publishedAt: string;
}>;

export type RenderDecision =
  | Readonly<{ mode: "published" }>
  | Readonly<{ mode: "published-in-grace"; until: string; code: BillingDenied["code"]; message: string }>
  | Readonly<{ mode: "free-fallback"; fallbackThemeId: string; code: BillingDenied["code"]; message: string }>
  | Readonly<{ mode: "unavailable"; code: BillingDenied["code"]; message: string }>;

/**
 * Storefront render. Never deletes anything: it only decides what to show.
 *
 * - entitled                                → render the published design
 * - lost entitlement, within store grace    → keep rendering it until `until`
 * - plan active but theme no longer allowed → render the published content with the free fallback theme
 * - no usable plan and grace over           → storefront unavailable (content kept)
 * - tenant mismatch                         → unavailable, always
 */
export function canRender(subject: BillingSubject, release: PublishedRelease, tiers: ThemeTierResolver): RenderDecision {
  if (!release || !sameTenant(release.tenantId, subject.tenantId)) {
    return Object.freeze({ mode: "unavailable", code: "TENANT_MISMATCH", message: deny("TENANT_MISMATCH").message });
  }
  const resolved = resolveEntitlements(subject);
  const decision: BillingDecision = resolved.allowed ? themeDecision(resolved.snapshot, release.themeId, tiers) : resolved;
  if (decision.allowed) return Object.freeze({ mode: "published" });

  if (decision.code === "TENANT_MISMATCH" || decision.code === "MISSING_TENANT_CONTEXT" || decision.code === "INVALID_CLOCK") {
    return Object.freeze({ mode: "unavailable", code: decision.code, message: decision.message });
  }

  const projected = resolved.allowed ? resolved.snapshot.subscription : subject.subscription && sameTenant(subject.subscription.tenantId, subject.tenantId)
    ? advanceSafely(subject)
    : null;
  const grace = projected?.renderGrace ?? null;
  const nowMs = parseInstant(subject.now) as number;
  const endsMs = grace ? parseInstant(grace.endsAt) : null;
  const startedMs = grace ? parseInstant(grace.startedAt) : null;
  const publishedMs = parseInstant(release.publishedAt);
  if (grace && endsMs !== null && startedMs !== null && publishedMs !== null && nowMs < endsMs && publishedMs <= startedMs) {
    return Object.freeze({ mode: "published-in-grace", until: grace.endsAt, code: decision.code, message: decision.message });
  }
  if (resolved.allowed) {
    return Object.freeze({ mode: "free-fallback", fallbackThemeId: subject.policy.fallbackFreeThemeId, code: decision.code, message: decision.message });
  }
  return Object.freeze({ mode: "unavailable", code: decision.code, message: decision.message });
}

function advanceSafely(subject: BillingSubject): Subscription | null {
  const sub = subject.subscription;
  if (!sub || !findPlan(subject.catalogue, sub.planId)) return sub ?? null;
  try {
    return advanceSubscriptionClock(sub, subject.now, { catalogue: subject.catalogue, policy: subject.policy });
  } catch {
    return null;
  }
}
