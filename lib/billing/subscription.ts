/**
 * Seller subscription lifecycle as a pure state machine.
 *
 * - Every status change goes through `transitionSubscription`, which checks an
 *   explicit table of allowed moves.
 * - Every change appends one frozen audit event (actor, time, reason,
 *   idempotency key). Earlier events are never edited or removed.
 * - Repeating a change with the same idempotency key returns the record
 *   unchanged, so provider retries and job re-runs are safe.
 * - Functions never mutate their input; they return a new record.
 *
 * Deadlines (trial end, renewal lapse, payment grace, cancellation end) are
 * applied by `advanceSubscriptionClock`, which uses the same transition path
 * with a `system` actor. Entitlement checks call it on a copy, so access is
 * correct even if the scheduled job has not run yet.
 */

import { findPlan, type BillingMarket, type BillingPolicy, type PlanCatalogue } from "./plans";
import { addDays, parseInstant } from "./time";

export const SUBSCRIPTION_STATUSES = ["trialing", "active", "past_due", "grace", "cancelled", "expired"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/**
 * Allowed moves. A status listed against itself is a renewal or plan change.
 * `grace` is entered only by Zayvi's own policy clock, never directly by a provider.
 */
export const SUBSCRIPTION_TRANSITIONS: Readonly<Record<SubscriptionStatus, readonly SubscriptionStatus[]>> = Object.freeze({
  trialing: Object.freeze(["trialing", "active", "past_due", "cancelled", "expired"] as SubscriptionStatus[]),
  active: Object.freeze(["active", "past_due", "cancelled", "expired"] as SubscriptionStatus[]),
  past_due: Object.freeze(["past_due", "active", "grace", "cancelled", "expired"] as SubscriptionStatus[]),
  grace: Object.freeze(["grace", "active", "cancelled", "expired"] as SubscriptionStatus[]),
  cancelled: Object.freeze(["cancelled", "active", "expired"] as SubscriptionStatus[]),
  expired: Object.freeze(["expired", "active"] as SubscriptionStatus[]),
});

export type BillingActor = Readonly<{
  type: "merchant" | "platform-admin" | "provider" | "system";
  /** Membership id, admin id, provider name or job name. Never an email address. */
  id: string;
}>;

export type SubscriptionAuditEvent = Readonly<{
  sequence: number;
  action: "created" | "status-changed" | "plan-changed" | "renewed";
  from: Readonly<{ status: SubscriptionStatus; planId: string }> | null;
  to: Readonly<{ status: SubscriptionStatus; planId: string }>;
  actor: BillingActor;
  /** When the change took effect (provider time for webhooks, deadline for clock changes). */
  at: string;
  /** When Zayvi recorded it. */
  recordedAt: string;
  reason: string;
  idempotencyKey: string;
}>;

/** Live-store protection after the seller loses an entitlement. See revocation.ts. */
export type RenderGrace = Readonly<{
  startedAt: string;
  endsAt: string;
  fromPlanId: string;
  reason: string;
}>;

export type Subscription = Readonly<{
  subscriptionId: string;
  tenantId: string;
  planId: string;
  /** Billing market: decides the price currency (GB → GBP, NG → NGN). */
  market: BillingMarket;
  status: SubscriptionStatus;
  /** Optimistic-concurrency version. Increases by one on every saved change. */
  version: number;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  pastDueSince: string | null;
  graceEndsAt: string | null;
  renderGrace: RenderGrace | null;
  provider: Readonly<{ name: string; subscriptionRef: string }> | null;
  lastProviderEvent: Readonly<{ eventId: string; occurredAt: string; sequence: number | null }> | null;
  audit: readonly SubscriptionAuditEvent[];
}>;

export type TransitionContext = Readonly<{
  actor: BillingActor;
  at: string;
  recordedAt?: string;
  reason: string;
  idempotencyKey: string;
  catalogue: PlanCatalogue;
  policy: BillingPolicy;
}>;

export type TransitionRequest = Readonly<{
  to: SubscriptionStatus;
  planId?: string;
  /** `undefined` keeps the current value; `null` clears it. */
  currentPeriodEnd?: string | null;
  trialEndsAt?: string | null;
}>;

export type TransitionErrorCode = "INVALID_TRANSITION" | "UNKNOWN_PLAN" | "INVALID_INPUT";

export type TransitionResult =
  | Readonly<{ ok: true; subscription: Subscription; changed: boolean; duplicate: boolean }>
  | Readonly<{ ok: false; code: TransitionErrorCode; message: string }>;

const fail = (code: TransitionErrorCode, message: string): TransitionResult => Object.freeze({ ok: false, code, message });

function contextProblem(ctx: TransitionContext): string | null {
  if (!ctx.actor || !ctx.actor.id?.trim() || !["merchant", "platform-admin", "provider", "system"].includes(ctx.actor.type)) return "A known actor is required.";
  if (parseInstant(ctx.at) === null) return "A valid change time is required.";
  if (ctx.recordedAt !== undefined && parseInstant(ctx.recordedAt) === null) return "A valid recorded time is required.";
  if (typeof ctx.reason !== "string" || !ctx.reason.trim() || ctx.reason.length > 500) return "A reason of up to 500 characters is required.";
  if (typeof ctx.idempotencyKey !== "string" || !ctx.idempotencyKey.trim() || ctx.idempotencyKey.length > 300) return "An idempotency key is required.";
  return null;
}

function appendAudit(audit: readonly SubscriptionAuditEvent[], event: Omit<SubscriptionAuditEvent, "sequence">) {
  const entry: SubscriptionAuditEvent = Object.freeze({ ...event, sequence: audit.length + 1 });
  return Object.freeze([...audit, entry]);
}

function sameNullable(a: string | null, b: string | null) {
  return a === b;
}

/** Start a new subscription. The first audit event records who created it and why. */
export function createSubscription(
  input: Readonly<{
    subscriptionId: string;
    tenantId: string;
    planId: string;
    market: BillingMarket;
    status: "trialing" | "active";
    currentPeriodEnd?: string | null;
    trialEndsAt?: string | null;
    provider?: Readonly<{ name: string; subscriptionRef: string }> | null;
  }>,
  ctx: TransitionContext,
): TransitionResult {
  const problem = contextProblem(ctx);
  if (problem) return fail("INVALID_INPUT", problem);
  if (!input.subscriptionId?.trim() || !input.tenantId?.trim()) return fail("INVALID_INPUT", "Subscription and tenant ids are required.");
  const plan = findPlan(ctx.catalogue, input.planId);
  if (!plan) return fail("UNKNOWN_PLAN", "The plan is not in the catalogue.");
  const trialEndsAt = input.status === "trialing" ? (input.trialEndsAt ?? addDays(ctx.at, plan.trialDays)) : null;
  if (input.status === "trialing" && parseInstant(trialEndsAt) === null) return fail("INVALID_INPUT", "A valid trial end is required.");
  const periodEnd = input.currentPeriodEnd ?? null;
  if (periodEnd !== null && parseInstant(periodEnd) === null) return fail("INVALID_INPUT", "A valid period end is required.");
  const subscription: Subscription = Object.freeze({
    subscriptionId: input.subscriptionId,
    tenantId: input.tenantId,
    planId: plan.id,
    market: input.market,
    status: input.status,
    version: 1,
    trialEndsAt,
    currentPeriodEnd: periodEnd,
    pastDueSince: null,
    graceEndsAt: null,
    renderGrace: null,
    provider: input.provider ? Object.freeze({ ...input.provider }) : null,
    lastProviderEvent: null,
    audit: appendAudit([], {
      action: "created",
      from: null,
      to: Object.freeze({ status: input.status, planId: plan.id }),
      actor: Object.freeze({ ...ctx.actor }),
      at: ctx.at,
      recordedAt: ctx.recordedAt ?? ctx.at,
      reason: ctx.reason.trim(),
      idempotencyKey: ctx.idempotencyKey,
    }),
  });
  return Object.freeze({ ok: true, subscription, changed: true, duplicate: false });
}

export function hasAppliedIdempotencyKey(subscription: Subscription, key: string): boolean {
  return subscription.audit.some((event) => event.idempotencyKey === key);
}

/** Apply one explicit, audited, idempotent change. */
export function transitionSubscription(
  subscription: Subscription,
  request: TransitionRequest,
  ctx: TransitionContext,
): TransitionResult {
  const problem = contextProblem(ctx);
  if (problem) return fail("INVALID_INPUT", problem);
  if (hasAppliedIdempotencyKey(subscription, ctx.idempotencyKey)) {
    return Object.freeze({ ok: true, subscription, changed: false, duplicate: true });
  }
  if (!(SUBSCRIPTION_STATUSES as readonly string[]).includes(request.to)) return fail("INVALID_INPUT", "Unknown subscription status.");
  if (!SUBSCRIPTION_TRANSITIONS[subscription.status].includes(request.to)) {
    return fail("INVALID_TRANSITION", `A subscription cannot move from ${subscription.status} to ${request.to}.`);
  }
  const planId = request.planId ?? subscription.planId;
  const newPlan = findPlan(ctx.catalogue, planId);
  if (!newPlan) return fail("UNKNOWN_PLAN", "The plan is not in the catalogue.");
  for (const value of [request.currentPeriodEnd, request.trialEndsAt]) {
    if (value !== undefined && value !== null && parseInstant(value) === null) return fail("INVALID_INPUT", "Dates must be ISO-8601 UTC timestamps.");
  }

  const to = request.to;
  let trialEndsAt = subscription.trialEndsAt;
  let currentPeriodEnd = request.currentPeriodEnd === undefined ? subscription.currentPeriodEnd : request.currentPeriodEnd;
  let pastDueSince = subscription.pastDueSince;
  let graceEndsAt = subscription.graceEndsAt;

  if (to === "trialing") {
    trialEndsAt = request.trialEndsAt ?? (subscription.status === "trialing" ? subscription.trialEndsAt : null) ?? addDays(ctx.at, newPlan.trialDays);
  } else if (request.trialEndsAt !== undefined) {
    trialEndsAt = request.trialEndsAt;
  }
  if (to === "active" || to === "trialing") { pastDueSince = null; graceEndsAt = null; }
  if (to === "past_due") pastDueSince = subscription.status === "past_due" ? subscription.pastDueSince : (subscription.pastDueSince ?? ctx.at);
  if (to === "grace") {
    graceEndsAt = subscription.status === "grace" && subscription.graceEndsAt ? subscription.graceEndsAt : addDays(ctx.at, ctx.policy.paymentGraceDays);
  }
  if (to === "expired") currentPeriodEnd = currentPeriodEnd ?? null;

  // Render grace: protects a live store after an entitlement it depends on is lost.
  const oldPlan = findPlan(ctx.catalogue, subscription.planId);
  const keepsFullAccess = to === "trialing" || to === "active" || to === "past_due" || to === "cancelled";
  const losesEverything = to === "grace" || to === "expired";
  const losesPremium = !!oldPlan?.entitlements.premiumThemes && !newPlan.entitlements.premiumThemes;
  let renderGrace = subscription.renderGrace;
  if (keepsFullAccess && newPlan.entitlements.premiumThemes) {
    renderGrace = null;
  } else if ((losesEverything && subscription.status !== to) || losesPremium) {
    renderGrace = subscription.renderGrace ?? Object.freeze({
      startedAt: ctx.at,
      endsAt: addDays(ctx.at, ctx.policy.storeGraceDays),
      fromPlanId: subscription.planId,
      reason: ctx.reason.trim(),
    });
  }

  const unchanged =
    to === subscription.status &&
    newPlan.id === subscription.planId &&
    sameNullable(trialEndsAt, subscription.trialEndsAt) &&
    sameNullable(currentPeriodEnd, subscription.currentPeriodEnd) &&
    sameNullable(pastDueSince, subscription.pastDueSince) &&
    sameNullable(graceEndsAt, subscription.graceEndsAt) &&
    renderGrace === subscription.renderGrace;
  if (unchanged) return Object.freeze({ ok: true, subscription, changed: false, duplicate: false });

  const action: SubscriptionAuditEvent["action"] =
    to !== subscription.status ? "status-changed" : newPlan.id !== subscription.planId ? "plan-changed" : "renewed";

  const next: Subscription = Object.freeze({
    ...subscription,
    planId: newPlan.id,
    status: to,
    version: subscription.version + 1,
    trialEndsAt,
    currentPeriodEnd,
    pastDueSince,
    graceEndsAt,
    renderGrace,
    audit: appendAudit(subscription.audit, {
      action,
      from: Object.freeze({ status: subscription.status, planId: subscription.planId }),
      to: Object.freeze({ status: to, planId: newPlan.id }),
      actor: Object.freeze({ ...ctx.actor }),
      at: ctx.at,
      recordedAt: ctx.recordedAt ?? ctx.at,
      reason: ctx.reason.trim(),
      idempotencyKey: ctx.idempotencyKey,
    }),
  });
  return Object.freeze({ ok: true, subscription: next, changed: true, duplicate: false });
}

type Due = { to: SubscriptionStatus; at: string; reason: string };

function nextDeadline(subscription: Subscription, policy: BillingPolicy): Due | null {
  switch (subscription.status) {
    case "trialing":
      return subscription.trialEndsAt
        ? { to: "expired", at: subscription.trialEndsAt, reason: "Free trial ended without a paid plan." }
        : null;
    case "active":
      return subscription.currentPeriodEnd
        ? { to: "past_due", at: subscription.currentPeriodEnd, reason: "Renewal payment was not confirmed by the end of the billing period." }
        : null;
    case "past_due": {
      const since = subscription.pastDueSince;
      return since
        ? { to: "grace", at: addDays(since, policy.pastDueDaysBeforeGrace), reason: "Payment still overdue; payment grace started." }
        : null;
    }
    case "grace":
      return subscription.graceEndsAt
        ? { to: "expired", at: subscription.graceEndsAt, reason: "Payment grace ended without payment." }
        : null;
    case "cancelled":
      return subscription.currentPeriodEnd
        ? { to: "expired", at: subscription.currentPeriodEnd, reason: "Cancelled plan reached the end of its paid period." }
        : { to: "expired", at: subscription.audit[subscription.audit.length - 1]?.at ?? "1970-01-01T00:00:00.000Z", reason: "Cancelled plan had no remaining paid period." };
    case "expired":
      return null;
  }
}

/**
 * Apply every deadline that has passed by `now`, oldest first, as audited
 * `system` transitions. Idempotent: running it again at the same or a later
 * time never repeats a change.
 */
export function advanceSubscriptionClock(
  subscription: Subscription,
  now: string,
  ctx: Readonly<{ catalogue: PlanCatalogue; policy: BillingPolicy; actorId?: string }>,
): Subscription {
  const nowMs = parseInstant(now);
  if (nowMs === null) throw new RangeError("Invalid clock time.");
  let current = subscription;
  for (let step = 0; step < 6; step += 1) {
    const due = nextDeadline(current, ctx.policy);
    if (!due) break;
    const dueMs = parseInstant(due.at);
    if (dueMs === null || dueMs > nowMs) break;
    const result = transitionSubscription(current, { to: due.to }, {
      actor: { type: "system", id: ctx.actorId ?? "billing-clock" },
      at: due.at,
      recordedAt: now,
      reason: due.reason,
      idempotencyKey: `clock:${current.subscriptionId}:${current.status}->${due.to}:${due.at}`,
      catalogue: ctx.catalogue,
      policy: ctx.policy,
    });
    if (!result.ok || !result.changed) break;
    current = result.subscription;
  }
  return current;
}

/** True when `next` keeps every earlier audit event exactly and only adds to the end. */
export function isAppendOnlyAuditExtension(previous: readonly SubscriptionAuditEvent[], next: readonly SubscriptionAuditEvent[]): boolean {
  if (next.length < previous.length) return false;
  for (let i = 0; i < previous.length; i += 1) {
    if (next[i] !== previous[i] && JSON.stringify(next[i]) !== JSON.stringify(previous[i])) return false;
  }
  return next.every((event, index) => event.sequence === index + 1);
}
