/**
 * Read-only ranking of the existing admin discovery candidates.
 *
 * Used by GET /api/admin/discovery/ranking. Pipeline:
 *   admin candidates -> import (adapter) -> deduplicate -> score per market -> rank.
 *
 * This module only reads. Its data port has a single GET-style method, and it
 * never approves, rejects, prices or publishes anything. Every ranked item
 * carries reviewRequired: true; the human decision stays on the existing
 * Product discovery page and its approve/reject APIs.
 */

import { deduplicateObservations } from "./dedupe";
import {
  adminCandidatesToImport,
  adminSuppliersToEvidence,
  PENDING_ADMIN_STATUS,
  type AdminCandidateLink,
  type AdminCandidateRejection,
  type AdminDiscoveryCandidate,
  type AdminFeedBatch,
  type AdminSupplier,
} from "./from-admin-candidates";
import { calculateMarketEconomics } from "../commerce-intelligence";
import { lowestUnitCost, marketContextFromSettings, type CostSettings } from "./cost-settings";
import { rankCandidates } from "./ranking";
import { DISCOVERY_SCORING_VERSION, scoreCandidate } from "./scoring";
import {
  DISCOVERY_MARKETS,
  type ConfidenceLevel,
  type DiscoveryMarket,
  type MergeReason,
  type ProductCandidate,
  type ScoreFactorName,
  type SourceRecord,
} from "./types";
import { compareStrings } from "./util";

export const RANKING_DISCLAIMER =
  "Scores are decision support only, based on the supplier data entered. They do not predict sales unless demand data is supplied.";

/** Where a human approves or rejects. This page and API never do. */
export const EXISTING_REVIEW_HREF = "/admin/discovery";

export const FACTOR_LABELS: Record<ScoreFactorName, string> = {
  demand: "Demand",
  trend: "Trend",
  competition: "Competition and price pressure",
  margin: "Margin after landed cost and fees",
  supplierReliability: "Supplier reliability",
  delivery: "Delivery feasibility",
  freshness: "Evidence freshness",
};

export type RankedFactor = {
  factor: ScoreFactorName;
  label: string;
  weight: number;
  score: number | null;
  evidence: string[];
  missing: string[];
  note: string;
};

export type DuplicateMember = AdminCandidateLink & { title: string };

export type DuplicateGroup = {
  /** Number of admin candidate records merged into this product. */
  size: number;
  mergeReasons: MergeReason[];
  members: DuplicateMember[];
  /** Every source record behind the group, with provenance. */
  provenance: SourceRecord[];
  possibleDuplicates: Array<{ otherCandidateId: string; otherTitle: string; similarity: number; note: string }>;
};

/** Best-case margin from the owner's cost settings. Not a forecast of sales. */
export type MarginEstimate = {
  currency: string;
  supplierCost: number;
  plannedPrice: number;
  profitPerSale: number;
  marginPercent: number;
};

export type RankedItem = {
  rank: number;
  market: DiscoveryMarket;
  candidateId: string;
  title: string;
  /** 0..100, or null when the engine withholds an overall score. */
  score: number | null;
  confidence: ConfidenceLevel;
  coverage: number;
  confidenceReasons: string[];
  factors: RankedFactor[];
  missingData: string[];
  /** False when no demand signal (sales rank or stated units) exists. Never estimated. */
  demandDataAvailable: boolean;
  explanation: string[];
  /** Null when no cost settings are saved for the market or the supplier cost is unknown. */
  marginEstimate: MarginEstimate | null;
  duplicateGroup: DuplicateGroup;
  /** Admin candidate ids still pending review in this group. */
  pendingAdminCandidateIds: string[];
  reviewHref: string;
  reviewRequired: true;
};

export type AlreadyReviewedItem = DuplicateMember & {
  note: string;
  reviewHref: string;
};

export type AdminRankingResponse = {
  reviewRequired: true;
  readOnly: true;
  disclaimer: string;
  generatedAt: string;
  scoringVersion: string;
  market: DiscoveryMarket | "all";
  items: RankedItem[];
  alreadyReviewed: AlreadyReviewedItem[];
  notRanked: AdminCandidateRejection[];
  dataWarnings: string[];
};

export type AdminRankingInput = {
  candidates: AdminDiscoveryCandidate[];
  batches?: AdminFeedBatch[];
  suppliers?: AdminSupplier[];
  market?: DiscoveryMarket;
  now: string;
  dataWarnings?: string[];
  /** Owner cost settings. Without them the margin factor stays "not scored". */
  costSettings?: CostSettings;
};

function marginEstimateFor(context: ReturnType<typeof marketContextFromSettings>): MarginEstimate | null {
  if (!context?.economics) return null;
  try {
    const result = calculateMarketEconomics(context.economics.currency as "GBP" | "NGN", context.economics.inputs);
    return {
      currency: result.currency,
      supplierCost: context.economics.inputs.supplierUnitCost,
      plannedPrice: result.customerPrice,
      profitPerSale: result.contribution,
      marginPercent: result.contributionMarginPercent,
    };
  } catch {
    return null;
  }
}

/** Pure: builds the ranking from already-fetched admin records. */
export function buildAdminDiscoveryRanking(input: AdminRankingInput): AdminRankingResponse {
  const imported = adminCandidatesToImport(input.candidates, { batches: input.batches ?? [] });
  const supplierEvidence = adminSuppliersToEvidence(input.suppliers ?? []);
  const candidates = deduplicateObservations(imported.observations, imported.records);
  const titleById = new Map(candidates.map((candidate) => [candidate.candidateId, candidate.title]));
  const markets = input.market ? [input.market] : DISCOVERY_MARKETS;

  const entries: Array<{ candidate: ProductCandidate; market: DiscoveryMarket; group: DuplicateGroup; pending: string[] }> = [];
  const alreadyReviewed: AlreadyReviewedItem[] = [];

  for (const candidate of candidates) {
    const members: DuplicateMember[] = candidate.observations
      .map((observation) => ({ ...imported.links[observation.observationId], title: observation.title }))
      .sort((a, b) => compareStrings(a.adminCandidateId, b.adminCandidateId));
    for (const market of markets) {
      const inMarket = members.filter((member) => member.market === market);
      if (!inMarket.length) continue;
      const pending = inMarket.filter((member) => member.status === PENDING_ADMIN_STATUS).map((member) => member.adminCandidateId);
      const group: DuplicateGroup = {
        size: members.length,
        mergeReasons: Array.from(new Set(candidate.mergeLog.map((entry) => entry.reason))).sort(compareStrings) as MergeReason[],
        members,
        provenance: candidate.sources,
        possibleDuplicates: candidate.possibleDuplicates.map((item) => ({
          otherCandidateId: item.otherCandidateId,
          otherTitle: titleById.get(item.otherCandidateId) ?? item.otherCandidateId,
          similarity: item.similarity,
          note: item.note,
        })),
      };
      // Decided candidates are shown, but not scored again for approval.
      for (const member of inMarket.filter((item) => item.status !== PENDING_ADMIN_STATUS)) {
        alreadyReviewed.push({
          ...member,
          note: `Already ${member.status.replaceAll("_", " ") || "reviewed"} on the Product discovery page; not re-scored.`,
          reviewHref: EXISTING_REVIEW_HREF,
        });
      }
      if (pending.length) entries.push({ candidate, market, group, pending });
    }
  }

  const contextFor = (entry: (typeof entries)[number], market: DiscoveryMarket) =>
    marketContextFromSettings(
      input.costSettings?.[market],
      market,
      lowestUnitCost(entry.candidate.observations.filter((item) => item.market === market).map((item) => ({ unitCost: item.offer?.unitCost }))),
    );

  const items: RankedItem[] = [];
  for (const market of markets) {
    const inMarket = entries.filter((entry) => entry.market === market);
    const scored = inMarket.map((entry) => ({
      entry,
      score: scoreCandidate({
        candidate: entry.candidate,
        market,
        now: input.now,
        supplierEvidence,
        context: contextFor(entry, market),
      }),
    }));
    const ranked = rankCandidates(scored.map(({ entry, score }) => ({ candidate: entry.candidate, score })));
    for (const row of ranked) {
      const entry = inMarket.find((item) => item.candidate.candidateId === row.candidateId) as (typeof inMarket)[number];
      const evidenceById = new Map(row.score.evidence.map((item) => [item.evidenceId, item.statement]));
      const factors: RankedFactor[] = row.score.factors.map((factor) => ({
        factor: factor.factor,
        label: FACTOR_LABELS[factor.factor],
        weight: factor.weight,
        score: factor.score,
        evidence: factor.evidenceIds.map((id) => evidenceById.get(id)).filter((text): text is string => Boolean(text)),
        missing: factor.missing,
        note: factor.note,
      }));
      items.push({
        rank: row.rank,
        market,
        candidateId: row.candidateId,
        title: row.title,
        score: row.total,
        confidence: row.confidence,
        coverage: row.coverage,
        confidenceReasons: row.score.confidenceReasons,
        factors,
        missingData: row.missingData,
        demandDataAvailable: factors.some((factor) => factor.factor === "demand" && factor.score !== null),
        explanation: row.explanation,
        marginEstimate: marginEstimateFor(contextFor(entry, market)),
        duplicateGroup: entry.group,
        pendingAdminCandidateIds: entry.pending,
        reviewHref: EXISTING_REVIEW_HREF,
        reviewRequired: true,
      });
    }
  }

  return {
    reviewRequired: true,
    readOnly: true,
    disclaimer: RANKING_DISCLAIMER,
    generatedAt: input.now,
    scoringVersion: DISCOVERY_SCORING_VERSION,
    market: input.market ?? "all",
    items,
    alreadyReviewed: alreadyReviewed.sort(
      (a, b) => compareStrings(a.market, b.market) || compareStrings(a.adminCandidateId, b.adminCandidateId),
    ),
    notRanked: imported.notImported,
    dataWarnings: input.dataWarnings ?? [],
  };
}

/** Read-only data port. It has one method and it can only read. */
export type AdminRankingReadPort = {
  get(path: string): Promise<{ ok: boolean; status: number; data: unknown }>;
};

export const RANKING_SOURCE_PATHS = {
  candidates: "/discovery-candidates?status=all",
  batches: "/supplier-feed/batches",
  suppliers: "/suppliers",
} as const;

function listFrom<T>(data: unknown, key: string): T[] {
  const value = data && typeof data === "object" ? (data as Record<string, unknown>)[key] : undefined;
  return Array.isArray(value) ? (value as T[]) : [];
}

/**
 * Fetches the same records the existing page reads, then ranks them.
 * Candidates are required; batch history and supplier verification are
 * optional extras: if they fail, the ranking still runs and says what is missing.
 */
export async function loadAdminDiscoveryRanking(
  port: AdminRankingReadPort,
  options: { market?: DiscoveryMarket; now: string; costSettings?: CostSettings },
): Promise<{ status: number; body: AdminRankingResponse | { error: string } }> {
  const [candidates, batches, suppliers] = await Promise.all([
    port.get(RANKING_SOURCE_PATHS.candidates),
    port.get(RANKING_SOURCE_PATHS.batches),
    port.get(RANKING_SOURCE_PATHS.suppliers),
  ]);
  if (!candidates.ok) {
    const backend = candidates.data && typeof candidates.data === "object" ? (candidates.data as { error?: unknown }).error : undefined;
    return {
      status: candidates.status || 502,
      body: { error: typeof backend === "string" ? backend : "Unable to load discovery candidates." },
    };
  }
  const dataWarnings: string[] = [];
  if (!batches.ok) dataWarnings.push("Supplier-feed history could not be loaded, so feed batch provenance is missing for every candidate.");
  if (!suppliers.ok) dataWarnings.push("Supplier list could not be loaded, so supplier verification is listed as missing data.");
  return {
    status: 200,
    body: buildAdminDiscoveryRanking({
      candidates: listFrom<AdminDiscoveryCandidate>(candidates.data, "candidates"),
      batches: batches.ok ? listFrom<AdminFeedBatch>(batches.data, "batches") : [],
      suppliers: suppliers.ok ? listFrom<AdminSupplier>(suppliers.data, "suppliers") : [],
      market: options.market,
      now: options.now,
      costSettings: options.costSettings,
      dataWarnings,
    }),
  };
}
