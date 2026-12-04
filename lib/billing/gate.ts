/**
 * Billing gate: the one switch that connects the pure billing checks to real
 * server code paths, safely.
 *
 * Env `ZAYVI_BILLING_ENFORCEMENT` (set by the owner / Team One in their own
 * hosting, never by code):
 * - `off` (default, also for unset or unknown values): does nothing. No
 *   subscription is loaded, no check runs, nothing is logged.
 * - `shadow`: loads the subscription and runs the check but NEVER blocks.
 *   When the answer would have been "no", writes one structured
 *   `console.warn` line (short tenant hash, check name, reason code only).
 * - `enforce`: blocks denials with HTTP 402 (plan/billing) or 403
 *   (permission), body `{error, code, message}`. Only when a real
 *   subscription loader is configured: with the default "not configured"
 *   loader, enforce behaves exactly like shadow and warns once, so sellers
 *   cannot be locked out before a subscription store exists.
 *
 * No Next.js or Node-only imports: usable from route handlers and Lambdas.
 */

import { ALLOWED, type BillingDecision, type BillingDenialCode } from "./decisions";
import { canEnableMarket, type BillingSubject } from "./entitlements";
import { DEFAULT_BILLING_POLICY, DEFAULT_PLAN_CATALOGUE, type BillingPolicy, type PlanCatalogue } from "./plans";
import type { Subscription } from "./subscription";

export const BILLING_ENFORCEMENT_ENV = "ZAYVI_BILLING_ENFORCEMENT";
export const BILLING_ENFORCEMENT_MODES = ["off", "shadow", "enforce"] as const;
export type BillingEnforcementMode = (typeof BILLING_ENFORCEMENT_MODES)[number];

type EnvLike = Readonly<Record<string, string | undefined>>;

function defaultEnv(): EnvLike {
  return typeof process !== "undefined" && process?.env ? process.env : {};
}

/** Reads the mode. Anything other than exactly `shadow` or `enforce` (after trimming, any case) is `off`. */
export function billingEnforcementMode(env: EnvLike = defaultEnv()): BillingEnforcementMode {
  const raw = String(env[BILLING_ENFORCEMENT_ENV] ?? "").trim().toLowerCase();
  return raw === "shadow" || raw === "enforce" ? raw : "off";
}

/** Returned by the default loader: there is no subscription store yet. */
export const SUBSCRIPTION_STORE_NOT_CONFIGURED = Object.freeze({ status: "not-configured" as const });
export type SubscriptionStoreNotConfigured = typeof SUBSCRIPTION_STORE_NOT_CONFIGURED;

/**
 * Port: load the subscription for a tenant id that came from verified server
 * context. Return `null` when the tenant has none (the check then denies).
 */
export type SubscriptionLoader = (tenantId: string) => Promise<Subscription | null | SubscriptionStoreNotConfigured>;

/** Default loader. Never touches a database. */
export const notConfiguredSubscriptionLoader: SubscriptionLoader = async () => SUBSCRIPTION_STORE_NOT_CONFIGURED;

function isNotConfigured(value: unknown): value is SubscriptionStoreNotConfigured {
  return !!value && typeof value === "object" && (value as { status?: unknown }).status === "not-configured";
}

/** Gate-only code for a loader failure under enforce (fail closed, retryable). */
export const BILLING_UNAVAILABLE = "BILLING_UNAVAILABLE" as const;
export const BILLING_UNAVAILABLE_MESSAGE = "We could not confirm your plan right now. Try again in a moment.";
export type BillingGateCode = BillingDenialCode | typeof BILLING_UNAVAILABLE;

/**
 * HTTP status for each denial. 403 = permission (wrong or missing business,
 * request that is never allowed), 402 = the plan or payment state. Typed as
 * a full record so a new code must be given a status here.
 */
export const BILLING_DENIAL_HTTP_STATUS: Readonly<Record<BillingDenialCode, 402 | 403>> = Object.freeze({
  MISSING_TENANT_CONTEXT: 403,
  TENANT_MISMATCH: 403,
  INVALID_CLOCK: 403,
  INVALID_INPUT: 403,
  UNKNOWN_THEME: 403,
  THEME_REVIEW_ONLY: 403,
  UNSUPPORTED_MARKET: 403,
  NO_MARKET_SELECTED: 403,
  MISSING_SUBSCRIPTION: 402,
  UNKNOWN_PLAN: 402,
  TRIAL_EXPIRED: 402,
  SUBSCRIPTION_EXPIRED: 402,
  PREMIUM_THEME_NOT_IN_PLAN: 402,
  PREMIUM_BLOCKED_DURING_GRACE: 402,
  MARKET_NOT_IN_PLAN: 402,
  MARKET_LIMIT_REACHED: 402,
  PRODUCT_LIMIT_REACHED: 402,
  CUSTOM_DOMAIN_NOT_IN_PLAN: 402,
  TEAM_SEAT_LIMIT_REACHED: 402,
});

/** Short, non-reversible label for logs (FNV-1a 32-bit). Never log the full tenant id. */
export function tenantLogLabel(tenantId: unknown): string {
  if (typeof tenantId !== "string" || !tenantId) return "none";
  let hash = 0x811c9dc5;
  for (let i = 0; i < tenantId.length; i += 1) {
    hash ^= tenantId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `t_${hash.toString(16).padStart(8, "0")}`;
}

/** The only fields ever logged. No ids, emails, names, tokens or request data. */
export type BillingGateLogEntry = Readonly<{
  event: "billing_gate_would_deny" | "billing_gate_store_not_configured";
  mode: BillingEnforcementMode;
  /** Mode actually applied (`shadow` when enforce fell back). */
  applied: "shadow";
  check: string;
  code?: BillingGateCode;
  tenant?: string;
  subscriptionStore: "configured" | "not-configured";
}>;

export type BillingGateLogger = (entry: BillingGateLogEntry) => void;

export const consoleBillingGateLogger: BillingGateLogger = (entry) => {
  console.warn(`[zayvi-billing] ${JSON.stringify(entry)}`);
};

let warnedEnforceWithoutStore = false;

/** Tests only: allow the one-time "enforce without store" warning to fire again. */
export function resetBillingGateWarningsForTests(): void {
  warnedEnforceWithoutStore = false;
}

export type BillingGateInput = Readonly<{
  /** Defaults to `billingEnforcementMode()` (reads the env). */
  mode?: BillingEnforcementMode;
  /** Tenant id from verified server context (session / withAuthorisedTenant). Never from the request body. */
  tenantId: string;
  /** Short stable name for logs, e.g. `canSaveThemeDraft`. */
  checkName: string;
  /** Pure check from lib/billing, closed over the request's already-validated values. */
  check: (subject: BillingSubject) => BillingDecision;
  /** Subscription loader port. Defaults to the "not configured" stub. */
  subjectLoader?: SubscriptionLoader;
  catalogue?: PlanCatalogue;
  policy?: BillingPolicy;
  /** Server clock. */
  now?: () => string;
  /** Where shadow and fallback lines go. Defaults to one `console.warn` line each. */
  onShadow?: BillingGateLogger;
}>;

export type BillingGateBody = Readonly<{ error: string; code: BillingGateCode; message: string }>;

export type BillingGateResult =
  | Readonly<{ allowed: true; mode: BillingEnforcementMode; applied: "off" | "shadow" | "enforce"; decision: BillingDecision | null }>
  | Readonly<{ allowed: false; mode: "enforce"; applied: "enforce"; status: 402 | 403 | 503; body: BillingGateBody }>;

const blocked = (status: 402 | 403 | 503, code: BillingGateCode, message: string): BillingGateResult =>
  Object.freeze({ allowed: false, mode: "enforce", applied: "enforce", status, body: Object.freeze({ error: message, code, message }) });

/**
 * Run one billing check at a hook point. Call it after authentication and
 * input validation and before any write. When `allowed` is false, return
 * `status` and `body` as the response and do not write.
 */
export async function runBillingGate(input: BillingGateInput): Promise<BillingGateResult> {
  const mode = input.mode ?? billingEnforcementMode();
  if (mode !== "shadow" && mode !== "enforce") {
    return Object.freeze({ allowed: true, mode: "off", applied: "off", decision: null });
  }

  const log = input.onShadow ?? consoleBillingGateLogger;
  const loader = input.subjectLoader ?? notConfiguredSubscriptionLoader;
  const tenant = tenantLogLabel(input.tenantId);

  let loaded: Awaited<ReturnType<SubscriptionLoader>>;
  try {
    loaded = loader === notConfiguredSubscriptionLoader ? SUBSCRIPTION_STORE_NOT_CONFIGURED : await loader(input.tenantId);
  } catch {
    if (mode === "enforce") return blocked(503, BILLING_UNAVAILABLE, BILLING_UNAVAILABLE_MESSAGE);
    safeLog(log, { event: "billing_gate_would_deny", mode, applied: "shadow", check: input.checkName, code: BILLING_UNAVAILABLE, tenant, subscriptionStore: "configured" });
    return Object.freeze({ allowed: true, mode, applied: "shadow", decision: null });
  }

  const storeConfigured = !isNotConfigured(loaded);
  if (mode === "enforce" && !storeConfigured && !warnedEnforceWithoutStore) {
    warnedEnforceWithoutStore = true;
    safeLog(log, { event: "billing_gate_store_not_configured", mode, applied: "shadow", check: input.checkName, subscriptionStore: "not-configured" });
  }

  const subject: BillingSubject = {
    tenantId: input.tenantId,
    subscription: storeConfigured ? (loaded as Subscription | null) : null,
    catalogue: input.catalogue ?? DEFAULT_PLAN_CATALOGUE,
    policy: input.policy ?? DEFAULT_BILLING_POLICY,
    now: input.now ? input.now() : new Date().toISOString(),
  };
  const decision = input.check(subject);
  if (decision.allowed) return Object.freeze({ allowed: true, mode, applied: mode === "enforce" && storeConfigured ? "enforce" : "shadow", decision });

  if (mode === "enforce" && storeConfigured) {
    return blocked(BILLING_DENIAL_HTTP_STATUS[decision.code] ?? 403, decision.code, decision.message);
  }
  safeLog(log, {
    event: "billing_gate_would_deny",
    mode,
    applied: "shadow",
    check: input.checkName,
    code: decision.code,
    tenant,
    subscriptionStore: storeConfigured ? "configured" : "not-configured",
  });
  return Object.freeze({ allowed: true, mode, applied: "shadow", decision });
}

function safeLog(log: BillingGateLogger, entry: BillingGateLogEntry) {
  try {
    log(Object.freeze(entry));
  } catch {
    // Logging must never change the request outcome.
  }
}

/**
 * Check for a market-settings change. Only markets being switched ON are
 * checked; switching markets off is always allowed. `currentlyEnabled` must be
 * read from the server, not the form.
 */
export function canEnableMarkets(subject: BillingSubject, requested: readonly string[], currentlyEnabled: readonly string[]): BillingDecision {
  const wanted = [...new Set(Array.isArray(requested) ? requested : [])];
  const current = Array.isArray(currentlyEnabled) ? currentlyEnabled : [];
  const kept = current.filter((market) => wanted.includes(market));
  for (const market of wanted) {
    if (kept.includes(market)) continue;
    const decision = canEnableMarket(subject, market, kept);
    if (!decision.allowed) return decision;
    kept.push(market);
  }
  return ALLOWED;
}
