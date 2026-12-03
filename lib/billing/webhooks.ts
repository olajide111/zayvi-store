/**
 * Provider-neutral billing webhook processor.
 *
 * No payment provider is wired here. A route handler supplies:
 *  - `verifier`: checks the provider signature over the RAW body (e.g. an
 *    HMAC verifier in the style of lib/kredal-signature.cjs);
 *  - `parser`: turns the provider payload into a ProviderBillingEvent;
 *  - `ledger`: remembers processed provider event ids (idempotency store);
 *  - `subscriptions`: loads/saves subscriptions with optimistic concurrency.
 *
 * Steps: verify → parse/validate → de-duplicate by provider event id →
 * reject stale or future-dated events → find the subscription through the
 * verified provider reference (never a tenant id from the payload) → ignore
 * events older than the last applied one (out-of-order safe) → apply one
 * audited transition → save → record in the ledger.
 *
 * Production adapters MUST perform the subscription save and ledger record in
 * one database transaction, with a unique constraint on (provider, event_id).
 */

import { findPlan, type BillingPolicy, type PlanCatalogue } from "./plans";
import { transitionSubscription, type Subscription, type SubscriptionStatus } from "./subscription";
import { parseInstant } from "./time";

/** Statuses a provider may report. `grace` is Zayvi's own policy state. */
export const PROVIDER_REPORTABLE_STATUSES = ["trialing", "active", "past_due", "cancelled", "expired"] as const;
export type ProviderReportableStatus = (typeof PROVIDER_REPORTABLE_STATUSES)[number];

/** Normalised provider event. Each event is a full snapshot of the subscription at `occurredAt`. */
export type ProviderBillingEvent = Readonly<{
  provider: string;
  eventId: string;
  occurredAt: string;
  /** Provider's monotonic sequence when it has one; preferred over time for ordering. */
  sequence: number | null;
  providerSubscriptionRef: string;
  status: ProviderReportableStatus;
  planId: string;
  currentPeriodEnd: string | null;
  trialEndsAt: string | null;
  /** Tenant id echoed in provider metadata, if any. Only ever used to REJECT a mismatch. */
  claimedTenantId: string | null;
}>;

export interface BillingSignatureVerifier {
  verify(input: Readonly<{ rawBody: string; headers: Readonly<Record<string, string | undefined>> }>): boolean | Promise<boolean>;
}

export interface BillingEventParser {
  /** Return null for payloads that are not billing subscription events. Must not throw. */
  parse(rawBody: string): ProviderBillingEvent | null;
}

export type LedgerEntry = Readonly<{
  provider: string;
  eventId: string;
  outcome: WebhookStatus;
  code: WebhookCode;
  subscriptionId: string | null;
  recordedAt: string;
}>;

export interface BillingEventLedger {
  find(provider: string, eventId: string): Promise<LedgerEntry | null>;
  /** Returns false when an entry already exists for (provider, eventId). Must never overwrite. */
  record(entry: LedgerEntry): Promise<boolean>;
}

export interface SubscriptionRepository {
  findByProviderRef(provider: string, providerSubscriptionRef: string): Promise<Subscription | null>;
  /** Save only if the stored version still equals `expectedVersion`. Returns false on conflict. */
  save(next: Subscription, expectedVersion: number): Promise<boolean>;
}

export type WebhookDependencies = Readonly<{
  provider: string;
  verifier: BillingSignatureVerifier;
  parser: BillingEventParser;
  ledger: BillingEventLedger;
  subscriptions: SubscriptionRepository;
  catalogue: PlanCatalogue;
  policy: BillingPolicy;
  now: () => string;
}>;

export type WebhookStatus = "applied" | "duplicate" | "ignored" | "rejected" | "retry";
export type WebhookCode =
  | "APPLIED"
  | "NO_CHANGE"
  | "DUPLICATE_EVENT"
  | "INVALID_SIGNATURE"
  | "MALFORMED_EVENT"
  | "PROVIDER_MISMATCH"
  | "STALE_EVENT"
  | "FUTURE_EVENT"
  | "UNKNOWN_SUBSCRIPTION"
  | "TENANT_MISMATCH"
  | "UNKNOWN_PLAN"
  | "OUT_OF_ORDER"
  | "INVALID_TRANSITION"
  | "CONCURRENT_UPDATE"
  | "CLOCK_UNAVAILABLE";

export type WebhookOutcome = Readonly<{
  status: WebhookStatus;
  code: WebhookCode;
  /** Suggested HTTP status. 2xx tells the provider to stop retrying; 401/400/503 do not. */
  httpStatus: 200 | 400 | 401 | 503;
  message: string;
  eventId: string | null;
  subscriptionId: string | null;
}>;

const outcome = (
  status: WebhookStatus,
  code: WebhookCode,
  message: string,
  eventId: string | null = null,
  subscriptionId: string | null = null,
): WebhookOutcome => {
  const httpStatus = code === "INVALID_SIGNATURE" ? 401 : code === "MALFORMED_EVENT" || code === "PROVIDER_MISMATCH" ? 400 : status === "retry" ? 503 : 200;
  return Object.freeze({ status, code, httpStatus, message, eventId, subscriptionId });
};

const EVENT_ID = /^[A-Za-z0-9._:-]{1,200}$/;
const REF = /^[A-Za-z0-9._:-]{1,200}$/;

/** Structural validation of a parsed event. Returns null when valid, else a reason. */
export function providerEventProblem(event: unknown): string | null {
  if (!event || typeof event !== "object") return "Event is not an object.";
  const e = event as Record<string, unknown>;
  if (typeof e.provider !== "string" || !REF.test(e.provider)) return "Invalid provider.";
  if (typeof e.eventId !== "string" || !EVENT_ID.test(e.eventId)) return "Invalid event id.";
  if (parseInstant(e.occurredAt) === null) return "Invalid event time.";
  if (e.sequence !== null && (!Number.isSafeInteger(e.sequence) || (e.sequence as number) < 0)) return "Invalid sequence.";
  if (typeof e.providerSubscriptionRef !== "string" || !REF.test(e.providerSubscriptionRef)) return "Invalid subscription reference.";
  if (!(PROVIDER_REPORTABLE_STATUSES as readonly string[]).includes(e.status as string)) return "Unsupported status.";
  if (typeof e.planId !== "string" || !e.planId) return "Invalid plan.";
  for (const key of ["currentPeriodEnd", "trialEndsAt"] as const) {
    if (e[key] !== null && parseInstant(e[key]) === null) return `Invalid ${key}.`;
  }
  if (e.claimedTenantId !== null && typeof e.claimedTenantId !== "string") return "Invalid tenant reference.";
  return null;
}

/** True when `event` is strictly newer than the last applied provider event. */
export function isNewerProviderEvent(
  event: Pick<ProviderBillingEvent, "eventId" | "occurredAt" | "sequence">,
  last: Subscription["lastProviderEvent"],
): boolean {
  if (!last) return true;
  if (event.sequence !== null && last.sequence !== null && event.sequence !== last.sequence) return event.sequence > last.sequence;
  const a = parseInstant(event.occurredAt) as number;
  const b = parseInstant(last.occurredAt) as number;
  if (a !== b) return a > b;
  return event.eventId > last.eventId; // deterministic tie-break for identical timestamps
}

export async function processBillingWebhook(
  request: Readonly<{ rawBody: string; headers: Readonly<Record<string, string | undefined>> }>,
  deps: WebhookDependencies,
): Promise<WebhookOutcome> {
  let verified = false;
  try {
    verified = typeof request.rawBody === "string" && (await deps.verifier.verify(request)) === true;
  } catch {
    verified = false;
  }
  if (!verified) return outcome("rejected", "INVALID_SIGNATURE", "The webhook signature could not be verified.");

  let event: ProviderBillingEvent | null = null;
  try {
    event = deps.parser.parse(request.rawBody);
  } catch {
    event = null;
  }
  if (!event || providerEventProblem(event)) return outcome("rejected", "MALFORMED_EVENT", "The webhook payload is not a supported billing event.");
  if (event.provider !== deps.provider) return outcome("rejected", "PROVIDER_MISMATCH", "The event came from a different provider.", event.eventId);

  const now = deps.now();
  const nowMs = parseInstant(now);
  if (nowMs === null) return outcome("retry", "CLOCK_UNAVAILABLE", "The server clock is unavailable.", event.eventId);

  const previous = await deps.ledger.find(event.provider, event.eventId);
  if (previous) return outcome("duplicate", "DUPLICATE_EVENT", "This event was already processed.", event.eventId, previous.subscriptionId);

  const finish = async (status: WebhookStatus, code: WebhookCode, message: string, subscriptionId: string | null) => {
    const recorded = await deps.ledger.record(Object.freeze({ provider: event!.provider, eventId: event!.eventId, outcome: status, code, subscriptionId, recordedAt: now }));
    if (!recorded) return outcome("duplicate", "DUPLICATE_EVENT", "This event was already processed.", event!.eventId, subscriptionId);
    return outcome(status, code, message, event!.eventId, subscriptionId);
  };

  const occurredMs = parseInstant(event.occurredAt) as number;
  if (nowMs - occurredMs > deps.policy.staleEventMaxAgeHours * 3_600_000) {
    return finish("rejected", "STALE_EVENT", "The event is too old to apply. Reconcile with the provider instead.", null);
  }
  if (occurredMs - nowMs > deps.policy.futureEventSkewMinutes * 60_000) {
    return finish("rejected", "FUTURE_EVENT", "The event is dated in the future.", null);
  }

  const subscription = await deps.subscriptions.findByProviderRef(event.provider, event.providerSubscriptionRef);
  if (!subscription || subscription.provider?.name !== event.provider || subscription.provider.subscriptionRef !== event.providerSubscriptionRef) {
    return finish("ignored", "UNKNOWN_SUBSCRIPTION", "No Zayvi subscription is linked to this provider reference.", null);
  }
  if (event.claimedTenantId !== null && event.claimedTenantId !== subscription.tenantId) {
    return finish("rejected", "TENANT_MISMATCH", "The event refers to a different business account.", subscription.subscriptionId);
  }
  if (!findPlan(deps.catalogue, event.planId)) {
    return finish("rejected", "UNKNOWN_PLAN", "The event refers to a plan Zayvi does not offer.", subscription.subscriptionId);
  }
  if (subscription.lastProviderEvent?.eventId === event.eventId) {
    return finish("duplicate", "DUPLICATE_EVENT", "This event was already applied.", subscription.subscriptionId);
  }
  if (!isNewerProviderEvent(event, subscription.lastProviderEvent)) {
    return finish("ignored", "OUT_OF_ORDER", "A newer provider event has already been applied.", subscription.subscriptionId);
  }

  const status: SubscriptionStatus = event.status;
  const result = transitionSubscription(
    subscription,
    {
      to: status,
      planId: event.planId,
      currentPeriodEnd: event.currentPeriodEnd,
      trialEndsAt: status === "trialing" ? event.trialEndsAt : undefined,
    },
    {
      actor: { type: "provider", id: event.provider },
      at: event.occurredAt,
      recordedAt: now,
      reason: `Provider reported ${status} on plan ${event.planId}.`,
      idempotencyKey: `${event.provider}:${event.eventId}`,
      catalogue: deps.catalogue,
      policy: deps.policy,
    },
  );
  if (!result.ok) {
    return finish("ignored", result.code === "INVALID_TRANSITION" ? "INVALID_TRANSITION" : "MALFORMED_EVENT", result.message, subscription.subscriptionId);
  }
  if (result.duplicate) return finish("duplicate", "DUPLICATE_EVENT", "This event was already applied.", subscription.subscriptionId);

  const next: Subscription = Object.freeze({
    ...result.subscription,
    version: subscription.version + 1,
    lastProviderEvent: Object.freeze({ eventId: event.eventId, occurredAt: event.occurredAt, sequence: event.sequence }),
  });
  const saved = await deps.subscriptions.save(next, subscription.version);
  if (!saved) return outcome("retry", "CONCURRENT_UPDATE", "The subscription changed at the same time. Please retry.", event.eventId, subscription.subscriptionId);

  return finish("applied", result.changed ? "APPLIED" : "NO_CHANGE", result.changed ? "Subscription updated." : "Event recorded; the subscription already matched.", subscription.subscriptionId);
}
