/**
 * Human review decisions for discovery candidates.
 *
 * Statuses: pending | approved | rejected | needs_more_evidence.
 * - Only a human reviewer, identified by a non-empty reviewer id, can approve
 *   or reject.
 * - An automated (system) actor may only ask for more evidence.
 * - Rejections and requests for more evidence need a reason.
 * - Every decision keeps the earlier ones in `history`.
 *
 * "approved" means the candidate may enter the existing catalogue review
 * flow (explicit customer price, compliance, then a separate publication
 * decision under docs/publication-and-approval-policy.md). There is no
 * publish status and no publish function in lib/discovery.
 */

import type { DiscoveryMarket, ReviewActor, ReviewDecision, ReviewStatus, Score } from "./types";
import { parseIsoTimestamp } from "./util";

export const REVIEW_STATUSES: readonly ReviewStatus[] = ["pending", "approved", "rejected", "needs_more_evidence"];

export const APPROVAL_MEANING =
  "Approved for catalogue review only. Pricing, compliance and publication remain separate decisions.";

export function createPendingReview(score: Pick<Score, "candidateId" | "market" | "scoringVersion" | "scoredAt">): ReviewDecision {
  return {
    candidateId: score.candidateId,
    market: score.market,
    status: "pending",
    reviewerId: null,
    decidedBy: null,
    reason: null,
    decidedAt: score.scoredAt,
    scoringVersion: score.scoringVersion,
    history: [],
  };
}

export type ReviewRequest = {
  status: Exclude<ReviewStatus, "pending">;
  actor: ReviewActor;
  reason?: string;
  decidedAt: string;
};

export class ReviewDecisionError extends Error {}

export function recordReviewDecision(current: ReviewDecision, request: ReviewRequest): ReviewDecision {
  if (!REVIEW_STATUSES.includes(request.status) || (request.status as ReviewStatus) === "pending") {
    throw new ReviewDecisionError(`Unsupported review status "${String(request.status)}".`);
  }
  const decidedAtMs = parseIsoTimestamp("decidedAt", request.decidedAt);
  if (decidedAtMs < Date.parse(current.decidedAt)) {
    throw new ReviewDecisionError("A review decision cannot be dated before the previous decision.");
  }
  const actor = request.actor;
  if (actor?.kind !== "human" && actor?.kind !== "system") {
    throw new ReviewDecisionError("A review decision needs an actor.");
  }
  const humanId = actor.kind === "human" && typeof actor.reviewerId === "string" ? actor.reviewerId.trim() : "";
  if ((request.status === "approved" || request.status === "rejected") && !humanId) {
    throw new ReviewDecisionError(`Only a human reviewer with a reviewer id can mark a candidate ${request.status}.`);
  }
  if (actor.kind === "system" && request.status !== "needs_more_evidence") {
    throw new ReviewDecisionError("Automated actors may only request more evidence.");
  }
  const reason = request.reason?.trim() || null;
  if ((request.status === "rejected" || request.status === "needs_more_evidence") && !reason) {
    throw new ReviewDecisionError(`A reason is required for ${request.status}.`);
  }
  const { history, ...previous } = current;
  return {
    candidateId: current.candidateId,
    market: current.market as DiscoveryMarket,
    status: request.status,
    reviewerId: humanId || null,
    decidedBy: actor.kind === "human" ? { kind: "human", reviewerId: humanId } : { kind: "system", systemId: actor.systemId },
    reason,
    decidedAt: new Date(decidedAtMs).toISOString(),
    scoringVersion: current.scoringVersion,
    history: [...history, previous],
  };
}
