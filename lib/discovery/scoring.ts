/**
 * Transparent, weighted discovery score for one candidate in one market.
 *
 * Every factor is scored 0..100 from stated evidence, or left as null with
 * the missing fields listed. Missing data is never filled in with a guess:
 * it lowers coverage and confidence instead. The total is the weighted mean
 * of the factors that have data, and is withheld (null) when less than
 * minimumCoveragePercent of the weight has data or when a critical factor
 * (demand or margin) has no data. Withholding stops a candidate with little
 * evidence from outranking a well-evidenced one.
 *
 * This score ranks candidates for human review. It is not the market
 * readiness rating in lib/market-assessment.ts, does not pass any publication
 * gate in lib/market-publication-policy.ts, and cannot publish anything.
 */

import { calculateMarketEconomics } from "../commerce-intelligence";
import type { ForecastResult } from "./forecast";
import {
  marketCurrency,
  type CandidateObservation,
  type ConfidenceLevel,
  type DiscoveryMarket,
  type Evidence,
  type FactorScore,
  type MarketContext,
  type ProductCandidate,
  type Score,
  type ScoreFactorName,
  type SupplierOfferObservation,
  type SupplierReliabilityEvidence,
} from "./types";
import { clamp, compareStrings, parseIsoTimestamp, round, stableHash, uniqueSorted } from "./util";

export const DISCOVERY_SCORING_VERSION = "discovery-1.0.0";

export const SCORE_FACTORS: readonly ScoreFactorName[] = [
  "demand",
  "trend",
  "competition",
  "margin",
  "supplierReliability",
  "delivery",
  "freshness",
];

export type ScoringConfig = {
  /** Relative weights; they are normalised, so they need not sum to 100. */
  weights: Record<ScoreFactorName, number>;
  /** Sources older than this lower confidence and are listed as stale. */
  staleAfterHours: number;
  /** Sources newer than this get a full freshness score. */
  freshWithinHours: number;
  /** Delivery days at or under the target score 100; at 2x target score 0. Not a verified service level. */
  deliveryTargetDays: Record<DiscoveryMarket, number>;
  /** Contribution margin (%) that earns a full margin score. */
  targetMarginPercent: number;
  /** Stated weekly units that earn a full demand-volume score. */
  demandUnitsForFullScore: number;
  /** Competing sellers at which the seller-count part scores 0. */
  maxCompetitors: number;
  /** Price above competitors' median by this fraction scores 0 on price position. */
  pricePremiumForZero: number;
  /** Orders needed before supplier performance rates are used. */
  minimumSupplierOrders: number;
  /** Total is withheld below this weight coverage. */
  minimumCoveragePercent: number;
  /** Fewer independent source names than this caps confidence at medium. */
  minimumIndependentSources: number;
};

export const DEFAULT_DISCOVERY_WEIGHTS: Record<ScoreFactorName, number> = {
  demand: 25,
  trend: 15,
  competition: 10,
  margin: 20,
  supplierReliability: 10,
  delivery: 10,
  freshness: 10,
};

export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  weights: DEFAULT_DISCOVERY_WEIGHTS,
  staleAfterHours: 14 * 24,
  freshWithinHours: 3 * 24,
  deliveryTargetDays: { GB: 5, NG: 10 },
  targetMarginPercent: 30,
  demandUnitsForFullScore: 200,
  maxCompetitors: 30,
  pricePremiumForZero: 0.5,
  minimumSupplierOrders: 20,
  minimumCoveragePercent: 50,
  minimumIndependentSources: 2,
};

const CRITICAL_FACTORS: ScoreFactorName[] = ["demand", "margin"];
const LEVELS: ConfidenceLevel[] = ["low", "medium", "high"];

export type ScoringInput = {
  candidate: ProductCandidate;
  market: DiscoveryMarket;
  /** Evaluation time (ISO 8601). Passed in so scoring is repeatable. */
  now: string;
  context?: MarketContext;
  supplierEvidence?: SupplierReliabilityEvidence[];
  /** Demand forecast for this candidate and market; its trend feeds the trend factor. */
  forecast?: ForecastResult;
  config?: Partial<ScoringConfig>;
};

type FactorDraft = { score: number | null; missing: string[]; evidence: Array<Omit<Evidence, "evidenceId" | "candidateId" | "market" | "factor">>; note: string };

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
}

function demandFactor(observations: CandidateObservation[], config: ScoringConfig): FactorDraft {
  const parts: number[] = [];
  const evidence: FactorDraft["evidence"] = [];
  for (const item of observations) {
    const demand = item.demand;
    if (!demand) continue;
    if (demand.salesRank !== null && demand.rankListSize !== null) {
      const rank = Math.min(demand.salesRank, demand.rankListSize);
      parts.push(100 * (1 - Math.log(rank) / Math.log(demand.rankListSize + 1)));
      evidence.push({ statement: `Sales rank ${demand.salesRank} of ${demand.rankListSize}`, value: demand.salesRank, unit: "rank", sourceRecordKeys: [item.sourceRecordKey] });
    }
    if (demand.weeklyUnits !== null) {
      parts.push(100 * Math.min(1, Math.log1p(demand.weeklyUnits) / Math.log1p(config.demandUnitsForFullScore)));
      evidence.push({ statement: `Source states ${demand.weeklyUnits} units sold per week`, value: demand.weeklyUnits, unit: "units/week", sourceRecordKeys: [item.sourceRecordKey] });
    }
  }
  const score = average(parts);
  return {
    score,
    missing: score === null ? ["marketplace sales rank or stated weekly units"] : [],
    evidence,
    note: score === null ? "No demand signal in this market." : `Average of ${parts.length} demand signal(s).`,
  };
}

function trendFactor(forecast: ForecastResult | undefined): FactorDraft {
  if (!forecast) return { score: null, missing: ["weekly demand history"], evidence: [], note: "No demand history supplied." };
  const trend = forecast.trend;
  if (trend.direction === "insufficient_data") {
    return { score: null, missing: [`at least 6 weeks of demand history (${trend.points} supplied)`], evidence: [], note: trend.note };
  }
  // Not significant -> neutral 50. Significant -> 50 +/- 50 at 5% weekly growth.
  const relative = trend.relativeSlopePerWeek ?? 0;
  const score = trend.significant ? clamp(50 + (50 * relative) / 0.05, 0, 100) : 50;
  return {
    score,
    missing: [],
    evidence: [{ statement: trend.note, value: trend.slopePerWeek, unit: "units/week per week", sourceRecordKeys: [] }],
    note: trend.significant ? `Significant ${trend.direction} trend.` : "No significant trend; scored neutral (50).",
  };
}

function competitionFactor(observations: CandidateObservation[], context: MarketContext | undefined, config: ScoringConfig, currency: string): FactorDraft {
  const parts: number[] = [];
  const missing: string[] = [];
  const evidence: FactorDraft["evidence"] = [];
  const sellerObs = observations.filter((item) => item.demand?.sellerCount !== null && item.demand?.sellerCount !== undefined);
  if (sellerObs.length) {
    const count = median(sellerObs.map((item) => item.demand?.sellerCount as number));
    parts.push(100 * (1 - Math.min(1, count / config.maxCompetitors)));
    evidence.push({ statement: `Median of ${count} competing sellers on matched listings`, value: count, unit: "sellers", sourceRecordKeys: sellerObs.map((item) => item.sourceRecordKey) });
  } else missing.push("competing seller count");

  const priceObs = observations.filter((item) => item.demand?.listedPrice !== null && item.demand?.listedPrice !== undefined);
  if (!priceObs.length) missing.push("competitor listed prices");
  if (context?.intendedPrice === undefined) missing.push("intended customer price");
  if (priceObs.length && context?.intendedPrice !== undefined) {
    const competitor = median(priceObs.map((item) => item.demand?.listedPrice as number));
    const ratio = competitor > 0 ? context.intendedPrice / competitor : Infinity;
    parts.push(ratio <= 1 ? 100 : 100 * Math.max(0, 1 - (ratio - 1) / config.pricePremiumForZero));
    evidence.push({ statement: `Intended price ${context.intendedPrice} ${currency} vs competitor median ${round(competitor)} ${currency}`, value: round(ratio, 3), unit: "price ratio", sourceRecordKeys: priceObs.map((item) => item.sourceRecordKey) });
  }
  const score = average(parts);
  return { score, missing, evidence, note: score === null ? "No competition data." : `Average of ${parts.length} competition signal(s).` };
}

function marginFactor(context: MarketContext | undefined, market: DiscoveryMarket, config: ScoringConfig): FactorDraft {
  const currency = marketCurrency(market);
  if (!context?.economics) {
    return { score: null, missing: ["landed cost and fee inputs (customer price, supplier cost, shipping, duty, fees)"], evidence: [], note: "Margin cannot be calculated without cost inputs." };
  }
  if (context.economics.currency !== currency) {
    return {
      score: null,
      missing: [`cost inputs in ${currency} (got ${context.economics.currency}; an explicit FX conversion record is required)`],
      evidence: [],
      note: "Currency mismatch; margin not calculated.",
    };
  }
  const economics = calculateMarketEconomics(currency, context.economics.inputs);
  const score = economics.contribution <= 0 ? 0 : clamp((economics.contributionMarginPercent / config.targetMarginPercent) * 100, 0, 100);
  return {
    score,
    missing: [],
    evidence: [{
      statement: `Contribution ${economics.contribution} ${currency} per unit (${economics.contributionMarginPercent}% margin) after landed cost and fees`,
      value: economics.contributionMarginPercent,
      unit: "%",
      sourceRecordKeys: [],
    }],
    note: `Target margin ${config.targetMarginPercent}% earns 100.`,
  };
}

function offersIn(observations: CandidateObservation[]): Array<{ offer: SupplierOfferObservation; sourceRecordKey: string }> {
  return observations
    .filter((item) => item.offer)
    .map((item) => ({ offer: item.offer as SupplierOfferObservation, sourceRecordKey: item.sourceRecordKey }))
    .sort((a, b) => compareStrings(a.offer.supplierId, b.offer.supplierId) || compareStrings(a.sourceRecordKey, b.sourceRecordKey));
}

function supplierFactor(observations: CandidateObservation[], evidenceList: SupplierReliabilityEvidence[], config: ScoringConfig): FactorDraft {
  const offers = offersIn(observations);
  if (!offers.length) return { score: null, missing: ["supplier offer in this market"], evidence: [], note: "No supplier offer." };
  let best: FactorDraft | null = null;
  for (const supplierId of uniqueSorted(offers.map((item) => item.offer.supplierId))) {
    const name = offers.find((item) => item.offer.supplierId === supplierId)?.offer.supplierName ?? supplierId;
    const record = evidenceList.find((item) => item.supplierId === supplierId);
    const parts: number[] = [];
    const missing: string[] = [];
    const evidence: FactorDraft["evidence"] = [];
    if (!record) missing.push(`verification status for supplier ${name}`);
    else {
      parts.push(record.verificationStatus === "verified" ? 100 : record.verificationStatus === "pending" ? 50 : 0);
      evidence.push({ statement: `Supplier ${name} verification: ${record.verificationStatus}`, value: record.verificationStatus, sourceRecordKeys: record.sourceRecordKey ? [record.sourceRecordKey] : [] });
      const orders = record.observedOrders ?? 0;
      const rates = [record.onTimeDispatchRate, record.defectRate, record.cancellationRate];
      if (orders >= config.minimumSupplierOrders && rates.every((rate) => rate !== undefined && rate >= 0 && rate <= 1)) {
        const performance = 100 * (record.onTimeDispatchRate as number) * (1 - (record.defectRate as number)) * (1 - (record.cancellationRate as number));
        parts.push(performance);
        evidence.push({ statement: `Supplier ${name}: ${round((record.onTimeDispatchRate as number) * 100)}% on-time dispatch over ${orders} orders`, value: round(performance), sourceRecordKeys: record.sourceRecordKey ? [record.sourceRecordKey] : [] });
      } else {
        missing.push(`supplier ${name} performance history (at least ${config.minimumSupplierOrders} orders with on-time, defect and cancellation rates)`);
      }
    }
    const score = average(parts);
    const draft: FactorDraft = { score, missing, evidence, note: score === null ? "No supplier reliability evidence." : `Best supplier: ${name}.` };
    if (!best || (score ?? -1) > (best.score ?? -1)) best = draft;
  }
  return best as FactorDraft;
}

function deliveryFactor(observations: CandidateObservation[], context: MarketContext | undefined, market: DiscoveryMarket, config: ScoringConfig): FactorDraft {
  const offers = offersIn(observations);
  if (!offers.length) return { score: null, missing: ["supplier offer in this market"], evidence: [], note: "No supplier offer." };
  const target = config.deliveryTargetDays[market];
  const available = offers.filter((item) => item.offer.stockStatus !== "out_of_stock");
  if (!available.length) {
    return {
      score: 0,
      missing: [],
      evidence: [{ statement: "Every supplier offer in this market is out of stock", value: "out_of_stock", sourceRecordKeys: offers.map((item) => item.sourceRecordKey) }],
      note: "Out of stock everywhere; delivery is not feasible now.",
    };
  }
  const missing: string[] = [];
  if (available.every((item) => item.offer.stockStatus === "unknown")) missing.push("supplier stock status");
  if (context?.transitDays === undefined) missing.push(`transit days to ${market}`);
  const withLead = available.filter((item) => item.offer.leadTimeDays !== null);
  if (!withLead.length) missing.push("supplier lead time");
  if (context?.transitDays === undefined || !withLead.length) {
    return { score: null, missing, evidence: [], note: "Delivery time cannot be estimated." };
  }
  const fastest = withLead.reduce((winner, item) => ((item.offer.leadTimeDays as number) < (winner.offer.leadTimeDays as number) ? item : winner));
  const days = (fastest.offer.leadTimeDays as number) + context.transitDays;
  const score = days <= target ? 100 : clamp(100 * (1 - (days - target) / target), 0, 100);
  return {
    score,
    missing,
    evidence: [{
      statement: `About ${days} days to customer (${fastest.offer.leadTimeDays} supplier lead + ${context.transitDays} transit) against a ${target}-day target`,
      value: days,
      unit: "days",
      sourceRecordKeys: [fastest.sourceRecordKey],
    }],
    note: missing.length ? "Stock status is unknown; estimate assumes the item can be dispatched." : `Target ${target} days for ${market}.`,
  };
}

function freshnessFactor(candidate: ProductCandidate, keys: string[], nowMs: number, config: ScoringConfig) {
  const parts: number[] = [];
  const stale: string[] = [];
  const missing: string[] = [];
  const evidence: FactorDraft["evidence"] = [];
  for (const source of candidate.sources.filter((item) => keys.includes(item.recordKey))) {
    const retrieved = Date.parse(source.retrievedAt);
    const observed = source.observedAt ? Date.parse(source.observedAt) : NaN;
    const time = Number.isFinite(observed) ? Math.min(observed, retrieved) : retrieved;
    if (!Number.isFinite(time) || time > nowMs + 5 * 60 * 1000) {
      missing.push(`valid timestamp for source ${source.sourceName} (${source.recordKey})`);
      parts.push(0);
      continue;
    }
    const ageHours = (nowMs - time) / 3_600_000;
    parts.push(ageHours <= config.freshWithinHours ? 100 : clamp(100 * (1 - (ageHours - config.freshWithinHours) / (config.staleAfterHours - config.freshWithinHours)), 0, 100));
    if (ageHours > config.staleAfterHours) stale.push(source.recordKey);
    evidence.push({
      statement: `${source.sourceName} data is ${round(ageHours / 24, 1)} days old${ageHours > config.staleAfterHours ? " (stale)" : ""}`,
      value: round(ageHours, 1),
      unit: "hours",
      sourceRecordKeys: [source.recordKey],
      ...(source.observedAt ? { observedAt: source.observedAt } : {}),
      retrievedAt: source.retrievedAt,
    });
  }
  const score = average(parts);
  return {
    draft: { score, missing: score === null ? ["source records for this market"] : missing, evidence, note: `Fresh within ${config.freshWithinHours}h; stale after ${config.staleAfterHours}h.` } as FactorDraft,
    stale,
  };
}

function resolveConfig(partial: Partial<ScoringConfig> | undefined): ScoringConfig {
  const config: ScoringConfig = {
    ...DEFAULT_SCORING_CONFIG,
    ...partial,
    weights: { ...DEFAULT_DISCOVERY_WEIGHTS, ...partial?.weights },
    deliveryTargetDays: { ...DEFAULT_SCORING_CONFIG.deliveryTargetDays, ...partial?.deliveryTargetDays },
  };
  for (const factor of SCORE_FACTORS) {
    const weight = config.weights[factor];
    if (!Number.isFinite(weight) || weight < 0) throw new Error(`Weight for ${factor} must be a non-negative number.`);
  }
  if (SCORE_FACTORS.every((factor) => config.weights[factor] === 0)) throw new Error("At least one weight must be above zero.");
  if (!(config.staleAfterHours > config.freshWithinHours) || config.freshWithinHours < 0) {
    throw new Error("staleAfterHours must be greater than freshWithinHours, and both non-negative.");
  }
  return config;
}

function lowerTo(current: ConfidenceLevel, cap: ConfidenceLevel): ConfidenceLevel {
  return LEVELS.indexOf(current) > LEVELS.indexOf(cap) ? cap : current;
}

export function scoreCandidate(input: ScoringInput): Score {
  const config = resolveConfig(input.config);
  const nowMs = parseIsoTimestamp("now", input.now);
  const { candidate, market } = input;
  const currency = marketCurrency(market);
  const observations = candidate.observations.filter((item) => item.market === market);
  const keys = uniqueSorted(observations.map((item) => item.sourceRecordKey));
  const freshness = freshnessFactor(candidate, keys, nowMs, config);

  const drafts: Record<ScoreFactorName, FactorDraft> = {
    demand: demandFactor(observations, config),
    trend: trendFactor(input.forecast),
    competition: competitionFactor(observations, input.context, config, currency),
    margin: marginFactor(input.context, market, config),
    supplierReliability: supplierFactor(observations, input.supplierEvidence ?? [], config),
    delivery: deliveryFactor(observations, input.context, market, config),
    freshness: freshness.draft,
  };

  const totalWeight = SCORE_FACTORS.reduce((total, factor) => total + config.weights[factor], 0);
  const presentWeight = SCORE_FACTORS.reduce((total, factor) => total + (drafts[factor].score === null ? 0 : config.weights[factor]), 0);
  const coverage = round((presentWeight / totalWeight) * 100, 1);

  const evidence: Evidence[] = [];
  const factors: FactorScore[] = SCORE_FACTORS.map((factor) => {
    const draft = drafts[factor];
    const ids = draft.evidence.map((item) => {
      const evidenceId = "ev_" + stableHash([candidate.candidateId, market, factor, item.statement].join("|"));
      evidence.push({ evidenceId, candidateId: candidate.candidateId, market, factor, ...item });
      return evidenceId;
    });
    const score = draft.score === null ? null : round(draft.score, 1);
    return {
      factor,
      weight: config.weights[factor],
      score,
      weightedContribution: score === null || presentWeight === 0 ? 0 : round((score * config.weights[factor]) / presentWeight, 2),
      evidenceIds: ids,
      missing: draft.missing,
      note: draft.note,
    };
  });

  const criticalMissing = CRITICAL_FACTORS.filter((factor) => drafts[factor].score === null && config.weights[factor] > 0);
  const total =
    coverage >= config.minimumCoveragePercent && !criticalMissing.length
      ? Math.round(factors.reduce((sum, item) => sum + (item.score === null ? 0 : (item.score * item.weight) / presentWeight), 0))
      : null;

  const missingData = factors.flatMap((item) => item.missing.map((field) => `${item.factor}: ${field}`));
  const reasons: string[] = [];
  let confidence: ConfidenceLevel = coverage >= 100 ? "high" : coverage >= 70 ? "medium" : "low";
  reasons.push(`${coverage}% of the scoring weight has data.`);
  if (criticalMissing.length) {
    confidence = lowerTo(confidence, "medium");
    reasons.push(`Critical evidence missing: ${criticalMissing.join(", ")}.`);
  }
  if (missingData.length) {
    // Even a partly scored factor with a missing field cannot be high confidence.
    confidence = lowerTo(confidence, "medium");
    reasons.push(`${missingData.length} data field(s) missing; see missingData.`);
  }
  if (freshness.stale.length) {
    confidence = LEVELS[Math.max(0, LEVELS.indexOf(confidence) - 1)];
    reasons.push(`${freshness.stale.length} source record(s) are older than ${config.staleAfterHours} hours; confidence lowered one level.`);
  }
  const independent = uniqueSorted(candidate.sources.filter((item) => keys.includes(item.recordKey)).map((item) => item.sourceName)).length;
  if (independent < config.minimumIndependentSources) {
    confidence = lowerTo(confidence, "medium");
    reasons.push(`Only ${independent} independent source(s); at least ${config.minimumIndependentSources} are needed for high confidence.`);
  }
  if (input.forecast?.notBetterThanBaseline) {
    confidence = lowerTo(confidence, "medium");
    reasons.push("The demand forecast is not better than a naive baseline, so the trend factor is weak evidence.");
  }
  if (candidate.possibleDuplicates.length) reasons.push("This candidate may duplicate another candidate; check before approving.");
  if (candidate.invalidIdentifiers.length) reasons.push(`Invalid identifiers were ignored: ${candidate.invalidIdentifiers.join(", ")}.`);
  if (total === null) {
    confidence = "low";
    reasons.push(
      criticalMissing.length
        ? `No total score until critical evidence exists (${criticalMissing.join(", ")}); a partial score would rank unknowns above evidenced products.`
        : `No total score: less than ${config.minimumCoveragePercent}% of the weight has data.`,
    );
  }

  return {
    candidateId: candidate.candidateId,
    market,
    total,
    coverage,
    factors,
    confidence,
    confidenceReasons: reasons,
    missingData,
    staleSources: freshness.stale,
    evidence,
    scoringVersion: DISCOVERY_SCORING_VERSION,
    scoredAt: new Date(nowMs).toISOString(),
  };
}
