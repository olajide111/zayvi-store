/**
 * Theme rollback planner (pure, storage-independent).
 *
 * Given a store's append-only release history, this module decides whether a
 * rollback may happen and, if so, describes ONE new release event that points
 * at the earlier content. It never edits or removes earlier events: applying a
 * plan means appending that event (see `appendReleaseEvent`).
 *
 * Everything external is injected: the entitlement check, the product check,
 * the clock and the ID generator. Unknown answers fail closed.
 *
 * This is not wired to the live Preview release endpoint
 * (infra/lambda/theme-releases.js). The fields it needs that the database does
 * not yet store (release sequence, review status, idempotency key) are
 * described in docs/team-two/rollback.md.
 */

export type ReleaseAction = "publish" | "rollback";

/** Review outcome recorded for the content when it was released. */
export type ReleaseReviewStatus = "approved" | "blocked" | "unreviewed" | "unknown";

export type ReleaseEvent = Readonly<{
  id: string;
  /** Monotonic, per-store release counter (1, 2, 3...). Used for compare-and-swap. */
  sequence: number;
  tenantId: string;
  storeId: string;
  /** Immutable store_theme_versions row that this release points at. */
  themeVersionId: string;
  /** Registered theme ID inside that version (for example "cinema"). */
  themeId: string;
  action: ReleaseAction;
  reviewStatus: ReleaseReviewStatus;
  /** Products the released content links to. Empty for today's studio drafts. */
  referencedProductIds: readonly string[];
  /** For a rollback: the earlier event whose content was restored. */
  rollbackOfEventId: string | null;
  actorMembershipId: string | null;
  reason: string;
  idempotencyKey: string | null;
  createdAt: string;
}>;

export type ReleaseHistory = Readonly<{
  tenantId: string;
  storeId: string;
  /** Sequence of the current (latest) release; 0 when nothing was ever released. */
  releaseSequence: number;
  events: readonly ReleaseEvent[];
}>;

export type RollbackCaller = Readonly<{
  tenantId: string;
  membershipId: string;
  role: string;
  /** Membership is active (not suspended, invited or removed). */
  active: boolean;
}>;

export type EntitlementDecision = "allowed" | "denied" | "unknown";

/** Port: is this store currently entitled to use this theme? */
export interface ThemeEntitlementPort {
  checkTheme(input: { tenantId: string; storeId: string; themeId: string }):
    EntitlementDecision | Promise<EntitlementDecision>;
}

/** Port: which of these product IDs no longer exist or are no longer published? */
export interface ProductAvailabilityPort {
  findUnavailableProducts(input: { tenantId: string; storeId: string; productIds: readonly string[] }):
    readonly string[] | Promise<readonly string[]>;
}

export type RollbackRequest = Readonly<{
  tenantId: string;
  storeId: string;
  /** The release sequence the person was looking at when they pressed Roll back. */
  expectedReleaseSequence: number;
  /** Client-generated key; repeating the same request returns the first result. */
  idempotencyKey: string;
  reason: string;
  /** Optional explicit target. When omitted, the previous known-good release is chosen. */
  targetEventId?: string;
  /** The person has seen the list of removed products and still wants to proceed. */
  acknowledgeRemovedProducts?: boolean;
}>;

export type RollbackDeps = Readonly<{
  entitlements: ThemeEntitlementPort;
  /** Required only when a candidate release references products. Missing means deny. */
  products?: ProductAvailabilityPort;
  newEventId: () => string;
  now: () => string;
  /** Roles allowed to roll back. Defaults to owner only. */
  allowedRoles?: readonly string[];
}>;

export type SkippedRelease = Readonly<{ eventId: string; sequence: number; themeId: string; reason: string }>;

export type RollbackPlan = Readonly<{
  kind: "planned";
  /** The new event to append. Earlier events are untouched. */
  event: ReleaseEvent;
  fromEvent: ReleaseEvent;
  targetEvent: ReleaseEvent;
  expectedReleaseSequence: number;
  nextReleaseSequence: number;
  /** Earlier releases passed over because they were not known-good. Show these to the person. */
  skipped: readonly SkippedRelease[];
  /** Things the person acknowledged (for example removed products). Show these too. */
  warnings: readonly string[];
  summary: string;
}>;

export type RollbackAlreadyApplied = Readonly<{
  kind: "already_applied";
  event: ReleaseEvent;
  summary: string;
}>;

export type RollbackOutcome = RollbackPlan | RollbackAlreadyApplied;

export type RollbackErrorCode =
  | "invalid_request"
  | "invalid_history"
  | "forbidden_tenant"
  | "forbidden_role"
  | "stale_version"
  | "idempotency_conflict"
  | "nothing_to_roll_back"
  | "no_known_good_release"
  | "target_not_found"
  | "target_not_known_good"
  | "entitlement_denied"
  | "products_removed"
  | "product_check_unavailable";

const STATUS: Record<RollbackErrorCode, number> = {
  invalid_request: 400,
  invalid_history: 500,
  forbidden_tenant: 403,
  forbidden_role: 403,
  stale_version: 409,
  idempotency_conflict: 409,
  nothing_to_roll_back: 409,
  no_known_good_release: 409,
  target_not_found: 404,
  target_not_known_good: 409,
  entitlement_denied: 403,
  products_removed: 409,
  product_check_unavailable: 503,
};

export class ThemeRollbackError extends Error {
  readonly code: RollbackErrorCode;
  readonly status: number;
  readonly details: Readonly<Record<string, unknown>>;
  constructor(code: RollbackErrorCode, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = "ThemeRollbackError";
    this.code = code;
    this.status = STATUS[code];
    this.details = Object.freeze({ ...details });
  }
}

export const DEFAULT_ROLLBACK_ROLES: readonly string[] = Object.freeze(["owner"]);

function fail(code: RollbackErrorCode, message: string, details?: Record<string, unknown>): never {
  throw new ThemeRollbackError(code, message, details);
}

function nonEmpty(value: unknown, max: number) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

function validateRequest(request: RollbackRequest) {
  if (!request || typeof request !== "object") fail("invalid_request", "A rollback request is required.");
  if (!nonEmpty(request.tenantId, 200) || !nonEmpty(request.storeId, 200)) fail("invalid_request", "Store details are missing.");
  if (!Number.isSafeInteger(request.expectedReleaseSequence) || request.expectedReleaseSequence < 0) {
    fail("invalid_request", "Refresh the release history before rolling back.");
  }
  if (!nonEmpty(request.idempotencyKey, 200)) fail("invalid_request", "A request key is required so repeats are safe.");
  if (!nonEmpty(request.reason, 500)) fail("invalid_request", "Enter a rollback note of up to 500 characters.");
  if (request.targetEventId !== undefined && !nonEmpty(request.targetEventId, 200)) {
    fail("invalid_request", "Choose a release to roll back to.");
  }
}

/** Checks the history is internally consistent. Returns events ordered oldest first. */
export function orderedReleaseEvents(history: ReleaseHistory): ReleaseEvent[] {
  if (!history || !Array.isArray(history.events) || !Number.isSafeInteger(history.releaseSequence) || history.releaseSequence < 0) {
    fail("invalid_history", "Release history is unreadable. Refresh before continuing.");
  }
  const events = [...history.events].sort((a, b) => a.sequence - b.sequence);
  const seenIds = new Set<string>();
  events.forEach((event, index) => {
    if (!Number.isSafeInteger(event.sequence) || event.sequence < 1) fail("invalid_history", "A release has an invalid sequence number.");
    if (index > 0 && events[index - 1].sequence === event.sequence) fail("invalid_history", "Two releases share a sequence number.");
    if (seenIds.has(event.id)) fail("invalid_history", "Two releases share an ID.");
    seenIds.add(event.id);
    if (event.tenantId !== history.tenantId || event.storeId !== history.storeId) {
      fail("invalid_history", "Release history contains another store's events.");
    }
  });
  const latest = events.length ? events[events.length - 1].sequence : 0;
  if (latest !== history.releaseSequence) fail("invalid_history", "The release pointer does not match the latest release event.");
  return events;
}

function authorise(caller: RollbackCaller, request: RollbackRequest, history: ReleaseHistory, allowedRoles: readonly string[]) {
  if (!caller || !caller.active || !nonEmpty(caller.membershipId, 200)) {
    fail("forbidden_tenant", "An active store membership is required.");
  }
  if (caller.tenantId !== request.tenantId || caller.tenantId !== history.tenantId || request.storeId !== history.storeId) {
    fail("forbidden_tenant", "You cannot change another store's theme.");
  }
  if (!allowedRoles.includes(caller.role)) fail("forbidden_role", "Only the store owner can roll back the theme.");
}

function sameRequest(event: ReleaseEvent, request: RollbackRequest) {
  return event.action === "rollback" && (request.targetEventId === undefined || event.rollbackOfEventId === request.targetEventId);
}

function notKnownGoodReason(event: ReleaseEvent): string | null {
  if (event.reviewStatus === "approved") return null;
  if (event.reviewStatus === "blocked") return "This release was blocked at review.";
  if (event.reviewStatus === "unreviewed") return "This release was never reviewed.";
  return "This release has no recorded review outcome.";
}

async function unavailableProducts(event: ReleaseEvent, deps: RollbackDeps): Promise<string[]> {
  const ids = Array.isArray(event.referencedProductIds) ? event.referencedProductIds : [];
  if (!ids.length) return [];
  if (!deps.products) fail("product_check_unavailable", "Product availability cannot be checked, so the rollback is held.");
  let missing: readonly string[];
  try {
    missing = await deps.products.findUnavailableProducts({ tenantId: event.tenantId, storeId: event.storeId, productIds: ids });
  } catch {
    fail("product_check_unavailable", "Product availability cannot be checked, so the rollback is held.");
  }
  if (!Array.isArray(missing)) fail("product_check_unavailable", "Product availability check returned an unreadable answer.");
  return ids.filter((id) => missing.includes(id));
}

async function entitlement(event: ReleaseEvent, deps: RollbackDeps): Promise<EntitlementDecision> {
  try {
    const decision = await deps.entitlements.checkTheme({ tenantId: event.tenantId, storeId: event.storeId, themeId: event.themeId });
    return decision === "allowed" || decision === "denied" ? decision : "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Plans a rollback. Check order:
 * 1. request shape, 2. history consistency, 3. caller tenant/store/role,
 * 4. idempotent repeat, 5. stale version (compare-and-swap),
 * 6. target selection (skipping blocked/unreviewed releases, surfaced in `skipped`),
 * 7. entitlement for the target theme (unknown = deny), 8. removed products.
 */
export async function planThemeRollback(
  history: ReleaseHistory,
  caller: RollbackCaller,
  request: RollbackRequest,
  deps: RollbackDeps,
): Promise<RollbackOutcome> {
  validateRequest(request);
  const events = orderedReleaseEvents(history);
  authorise(caller, request, history, deps.allowedRoles ?? DEFAULT_ROLLBACK_ROLES);

  const repeat = events.find((event) => event.idempotencyKey === request.idempotencyKey);
  if (repeat) {
    if (!sameRequest(repeat, request)) {
      fail("idempotency_conflict", "This request key was already used for a different release action.", { eventId: repeat.id });
    }
    return Object.freeze({
      kind: "already_applied" as const,
      event: repeat,
      summary: `This rollback was already recorded as release ${repeat.sequence}. Nothing new was written.`,
    });
  }

  if (request.expectedReleaseSequence !== history.releaseSequence) {
    fail("stale_version", "The theme was changed by someone else. Refresh the release history and try again.", {
      expected: request.expectedReleaseSequence,
      actual: history.releaseSequence,
    });
  }

  const current = events[events.length - 1];
  if (!current) fail("nothing_to_roll_back", "No theme has been released yet, so there is nothing to roll back to.");
  const earlier = events.slice(0, -1).filter((event) => event.themeVersionId !== current.themeVersionId);
  if (!earlier.length) fail("nothing_to_roll_back", "There is no earlier released design to roll back to.");

  const skipped: SkippedRelease[] = [];
  let target: ReleaseEvent | undefined;
  if (request.targetEventId !== undefined) {
    target = events.find((event) => event.id === request.targetEventId);
    if (!target) fail("target_not_found", "That release is not in this store's history.");
    if (target.themeVersionId === current.themeVersionId) fail("nothing_to_roll_back", "That design is already live.");
    const reason = notKnownGoodReason(target);
    if (reason) fail("target_not_known_good", `${reason} It cannot be restored by rollback.`, { eventId: target.id });
  } else {
    // Walk back from the newest earlier release; take the first known-good one.
    const seenVersions = new Set<string>();
    for (const event of [...earlier].reverse()) {
      if (seenVersions.has(event.themeVersionId)) continue;
      seenVersions.add(event.themeVersionId);
      const reason = notKnownGoodReason(event);
      if (reason) {
        skipped.push(Object.freeze({ eventId: event.id, sequence: event.sequence, themeId: event.themeId, reason }));
        continue;
      }
      target = event;
      break;
    }
    if (!target) {
      fail("no_known_good_release", "No earlier release passed review, so nothing can be restored automatically.", {
        skipped: Object.freeze([...skipped]),
      });
    }
  }

  const decision = await entitlement(target, deps);
  if (decision !== "allowed") {
    fail(
      "entitlement_denied",
      decision === "denied"
        ? `This store no longer has access to the "${target.themeId}" theme, so it cannot be restored.`
        : `Theme access for "${target.themeId}" could not be confirmed, so the rollback is held.`,
      { eventId: target.id, themeId: target.themeId, decision },
    );
  }

  const removed = await unavailableProducts(target, deps);
  const warnings: string[] = [];
  if (removed.length) {
    if (request.acknowledgeRemovedProducts !== true) {
      fail("products_removed", `The earlier design links to ${removed.length} product(s) that are no longer available. Review them before restoring.`, {
        eventId: target.id,
        productIds: Object.freeze([...removed]),
      });
    }
    warnings.push(`Restored design links to unavailable product(s): ${removed.join(", ")}.`);
  }

  const nextReleaseSequence = history.releaseSequence + 1;
  const event: ReleaseEvent = Object.freeze({
    id: deps.newEventId(),
    sequence: nextReleaseSequence,
    tenantId: history.tenantId,
    storeId: history.storeId,
    themeVersionId: target.themeVersionId,
    themeId: target.themeId,
    action: "rollback" as const,
    reviewStatus: target.reviewStatus,
    referencedProductIds: Object.freeze([...target.referencedProductIds]),
    rollbackOfEventId: target.id,
    actorMembershipId: caller.membershipId,
    reason: request.reason.trim(),
    idempotencyKey: request.idempotencyKey,
    createdAt: deps.now(),
  });

  return Object.freeze({
    kind: "planned" as const,
    event,
    fromEvent: current,
    targetEvent: target,
    expectedReleaseSequence: history.releaseSequence,
    nextReleaseSequence,
    skipped: Object.freeze([...skipped]),
    warnings: Object.freeze(warnings),
    summary: `Restore "${target.themeId}" from release ${target.sequence}, replacing release ${current.sequence}. This is recorded as new release ${nextReleaseSequence}; history is kept.`,
  });
}

/**
 * Reference append with compare-and-swap. Returns a NEW history; the input is
 * not modified. A real repository must do the same in one transaction, e.g.
 * `UPDATE store_theme_releases SET release_sequence=$next ... WHERE release_sequence=$expected`
 * and insert the event only when exactly one row was updated.
 */
export function appendReleaseEvent(history: ReleaseHistory, event: ReleaseEvent, expectedReleaseSequence: number): ReleaseHistory {
  orderedReleaseEvents(history);
  if (expectedReleaseSequence !== history.releaseSequence || event.sequence !== history.releaseSequence + 1) {
    fail("stale_version", "The theme was changed by someone else. Refresh the release history and try again.", {
      expected: expectedReleaseSequence,
      actual: history.releaseSequence,
    });
  }
  if (event.tenantId !== history.tenantId || event.storeId !== history.storeId) {
    fail("forbidden_tenant", "You cannot change another store's theme.");
  }
  if (history.events.some((existing) => existing.id === event.id || (event.idempotencyKey !== null && existing.idempotencyKey === event.idempotencyKey))) {
    fail("idempotency_conflict", "This release event was already recorded.");
  }
  return Object.freeze({
    tenantId: history.tenantId,
    storeId: history.storeId,
    releaseSequence: event.sequence,
    events: Object.freeze([...history.events, event]),
  });
}
