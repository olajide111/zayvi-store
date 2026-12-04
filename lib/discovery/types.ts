/**
 * Zayvi product discovery: shared types.
 *
 * Discovery finds products that might sell, ranks them with evidence and
 * forecasts demand. It is review-first: nothing in lib/discovery can publish
 * a product, change a customer price or approve a supplier. An "approved"
 * review decision only means a human reviewer agreed the candidate may move
 * into the existing catalogue review flow, where publication is a separate,
 * gated decision (see docs/publication-and-approval-policy.md).
 *
 * Market codes and currencies reuse INITIAL_MARKETS from
 * lib/commerce-intelligence.ts. Margin uses MarketCostInputs and
 * calculateMarketEconomics from the same module.
 */

import type { MarketCostInputs } from "../commerce-intelligence";
import { INITIAL_MARKETS } from "../commerce-intelligence";

/** Destination markets handled by discovery: "GB" (GBP) and "NG" (NGN). */
export type DiscoveryMarket = keyof typeof INITIAL_MARKETS;

export const DISCOVERY_MARKETS = Object.keys(INITIAL_MARKETS) as DiscoveryMarket[];

export function marketCurrency(market: DiscoveryMarket): string {
  return INITIAL_MARKETS[market].currency;
}

export function isDiscoveryMarket(value: unknown): value is DiscoveryMarket {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(INITIAL_MARKETS, value);
}

/** Supplier stock states, as accepted by the supplier inventory sync API. */
export type SupplierStockStatus = "unknown" | "in_stock" | "limited" | "out_of_stock" | "preorder";

export const SUPPLIER_STOCK_STATUSES: readonly SupplierStockStatus[] = [
  "unknown",
  "in_stock",
  "limited",
  "out_of_stock",
  "preorder",
];

export type SourceKind = "supplier_feed" | "marketplace_ranking" | "manual" | "other";

export type RawMetricValue = number | string | boolean | null;

/**
 * One record exactly as it came from a source, with provenance.
 * Raw metrics are kept unchanged so a reviewer can check them.
 */
export type SourceRecord = {
  /** Stable key: same source, ref and content give the same key. */
  recordKey: string;
  /** Human-readable source name, e.g. "Acme Supplies nightly feed". */
  sourceName: string;
  sourceKind: SourceKind;
  /** URL or reference (batch id, file name, listing reference). */
  sourceRef: string;
  /** When Zayvi retrieved the data (ISO 8601, UTC). */
  retrievedAt: string;
  /** When the source says the data was observed, if it says. */
  observedAt?: string;
  /** Licence or terms note: what Zayvi may do with this data. */
  licenceNote: string;
  rawMetrics: Record<string, RawMetricValue>;
};

export type ObservedIdentifiers = {
  /** GTIN/UPC/EAN as supplied (normalised during deduplication). */
  gtin?: string;
  supplierId?: string;
  supplierSku?: string;
  /** Supplier's own product reference (externalProductId in the feed API). */
  supplierRef?: string;
  /** Marketplace listing reference. */
  listingRef?: string;
};

export type SupplierOfferObservation = {
  supplierId: string;
  supplierName: string;
  currency: string;
  unitCost: number | null;
  minimumOrderQuantity: number | null;
  leadTimeDays: number | null;
  stockStatus: SupplierStockStatus;
  externalStockQuantity: number | null;
};

export type DemandObservation = {
  /** Marketplace sales rank (1 = best). */
  salesRank: number | null;
  /** Size of the ranking list the rank came from. */
  rankListSize: number | null;
  /** Units per week, only when the source states it. Never estimated here. */
  weeklyUnits: number | null;
  /** Listed price in the market currency. */
  listedPrice: number | null;
  currency: string | null;
  /** Number of competing sellers on the listing, when stated. */
  sellerCount: number | null;
};

/** One row from one source, before deduplication. */
export type CandidateObservation = {
  observationId: string;
  sourceRecordKey: string;
  market: DiscoveryMarket;
  title: string;
  brand?: string;
  category?: string;
  identifiers: ObservedIdentifiers;
  offer?: SupplierOfferObservation;
  demand?: DemandObservation;
};

export type MergeReason = "gtin" | "supplier_sku" | "supplier_ref" | "fuzzy_title";

export type MergeLogEntry = {
  reason: MergeReason;
  observationIds: [string, string];
  /** Title similarity, present for fuzzy merges. */
  similarity?: number;
};

export type PossibleDuplicate = {
  otherCandidateId: string;
  similarity: number;
  note: string;
};

/**
 * A deduplicated product candidate. Always "pending_review" in discovery:
 * there is no published state in this module.
 */
export type ProductCandidate = {
  candidateId: string;
  title: string;
  normalisedTitle: string;
  brand?: string;
  normalisedBrand?: string;
  category?: string;
  markets: DiscoveryMarket[];
  identifiers: {
    gtins: string[];
    supplierSkus: string[];
    supplierRefs: string[];
    listingRefs: string[];
  };
  invalidIdentifiers: string[];
  observations: CandidateObservation[];
  /** Every source record that contributed. Merges never drop provenance. */
  sources: SourceRecord[];
  mergeLog: MergeLogEntry[];
  possibleDuplicates: PossibleDuplicate[];
  status: "pending_review";
};

export type ScoreFactorName =
  | "demand"
  | "trend"
  | "competition"
  | "margin"
  | "supplierReliability"
  | "delivery"
  | "freshness";

export type EvidenceKind = ScoreFactorName;

/** A structured, checkable statement backing one factor. */
export type Evidence = {
  evidenceId: string;
  candidateId: string;
  market: DiscoveryMarket;
  factor: EvidenceKind;
  /** Plain statement of the fact, e.g. "Sales rank 12 of 500". */
  statement: string;
  value: number | string | null;
  unit?: string;
  sourceRecordKeys: string[];
  observedAt?: string;
  retrievedAt?: string;
};

export type ConfidenceLevel = "low" | "medium" | "high";

export type FactorScore = {
  factor: ScoreFactorName;
  weight: number;
  /** 0..100, or null when the data is missing. Never filled in. */
  score: number | null;
  weightedContribution: number;
  evidenceIds: string[];
  missing: string[];
  note: string;
};

export type Score = {
  candidateId: string;
  market: DiscoveryMarket;
  /** 0..100 over the factors that have data; null when coverage is too low or demand/margin evidence is missing. */
  total: number | null;
  /** Share of total weight that had data, 0..100. */
  coverage: number;
  factors: FactorScore[];
  confidence: ConfidenceLevel;
  confidenceReasons: string[];
  /** Every data field that was missing. */
  missingData: string[];
  /** Source records older than the configured stale age. */
  staleSources: string[];
  evidence: Evidence[];
  scoringVersion: string;
  scoredAt: string;
};

export type ReviewStatus = "pending" | "approved" | "rejected" | "needs_more_evidence";

export type ReviewActor = { kind: "human"; reviewerId: string } | { kind: "system"; systemId: string };

/**
 * A human review decision on one candidate in one market.
 * "approved" means: may enter the catalogue review flow. It does not publish.
 */
export type ReviewDecision = {
  candidateId: string;
  market: DiscoveryMarket;
  status: ReviewStatus;
  /** Set only when a human made the decision. Required for "approved". */
  reviewerId: string | null;
  decidedBy: ReviewActor | null;
  reason: string | null;
  decidedAt: string;
  scoringVersion: string;
  /** Prior decisions on this candidate/market, oldest first. */
  history: Array<Omit<ReviewDecision, "history">>;
};

/** Optional per-market inputs that do not come from feeds. */
export type MarketContext = {
  /** Landed cost and fee inputs in the market currency. */
  economics?: { currency: string; inputs: MarketCostInputs };
  /** Transit days from supplier dispatch to customer in this market. */
  transitDays?: number;
  /** Intended customer price in market currency (for price pressure). */
  intendedPrice?: number;
};

export type SupplierReliabilityEvidence = {
  supplierId: string;
  verificationStatus: "verified" | "pending" | "unverified";
  /** Orders observed; performance rates are used only with enough orders. */
  observedOrders?: number;
  onTimeDispatchRate?: number;
  defectRate?: number;
  cancellationRate?: number;
  sourceRecordKey?: string;
};
