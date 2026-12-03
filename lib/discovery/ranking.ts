/**
 * Ranking and plain-language explanations.
 *
 * Order: total score (highest first, "no score" last), then confidence
 * (high, medium, low), then coverage, then candidate id. The last key makes
 * the order stable and repeatable.
 *
 * Explanations are built from the structured factors and evidence; no AI
 * call is needed. An optional ExplanationWriterPort can rephrase them, but
 * the rewrite is accepted only if it restates the structured evidence: it may
 * not introduce numbers that are not in the evidence, or sales claims such as
 * "guaranteed" or "best seller". Otherwise the deterministic text is used.
 */

import { INITIAL_MARKETS } from "../commerce-intelligence";
import { createPendingReview } from "./review";
import type { ConfidenceLevel, ProductCandidate, ReviewDecision, Score, ScoreFactorName } from "./types";
import { compareStrings, round } from "./util";

const FACTOR_LABELS: Record<ScoreFactorName, string> = {
  demand: "Demand",
  trend: "Trend",
  competition: "Competition and price pressure",
  margin: "Margin after landed cost and fees",
  supplierReliability: "Supplier reliability",
  delivery: "Delivery feasibility",
  freshness: "Evidence freshness",
};

const CONFIDENCE_ORDER: Record<ConfidenceLevel, number> = { high: 2, medium: 1, low: 0 };

export const REVIEW_ONLY_SENTENCE =
  "This ranking is for human review. It does not approve, price or list the product.";

/** Plain-language sentences generated only from the score's structured fields. */
export function explainScore(score: Score, candidate?: Pick<ProductCandidate, "title">): string[] {
  const marketName = INITIAL_MARKETS[score.market].name;
  const subject = candidate ? `"${candidate.title}"` : "This candidate";
  const sentences: string[] = [];
  sentences.push(
    score.total === null
      ? `${subject} has no overall score for ${marketName} yet: only ${score.coverage}% of the scoring weight has evidence.`
      : `${subject} scores ${score.total} out of 100 for ${marketName}, with ${score.confidence} confidence (${score.coverage}% of the scoring weight has evidence).`,
  );
  const byId = new Map(score.evidence.map((item) => [item.evidenceId, item]));
  for (const factor of score.factors) {
    if (factor.score === null) continue;
    const statements = factor.evidenceIds
      .map((id) => byId.get(id)?.statement)
      .filter((statement): statement is string => Boolean(statement))
      .map((statement) => statement.replace(/[.\s]+$/, ""));
    sentences.push(
      `${FACTOR_LABELS[factor.factor]} scored ${round(factor.score, 0)}` +
        (statements.length ? `: ${statements.join("; ")}.` : ".") +
        (factor.note && !statements.length ? ` ${factor.note}` : ""),
    );
  }
  const unscored = score.factors.filter((factor) => factor.score === null).map((factor) => FACTOR_LABELS[factor.factor].toLowerCase());
  if (unscored.length) sentences.push(`Not scored because data is missing: ${unscored.join(", ")}.`);
  if (score.missingData.length) sentences.push(`Missing data: ${score.missingData.join("; ")}.`);
  if (score.staleSources.length) sentences.push(`${score.staleSources.length} source record(s) are stale and lowered confidence.`);
  sentences.push(REVIEW_ONLY_SENTENCE);
  return sentences;
}

export type RankedCandidate = {
  rank: number;
  candidateId: string;
  title: string;
  market: Score["market"];
  total: number | null;
  confidence: ConfidenceLevel;
  coverage: number;
  explanation: string[];
  missingData: string[];
  score: Score;
  review: ReviewDecision;
};

export type RankingEntry = { candidate: ProductCandidate; score: Score; review?: ReviewDecision };

export function compareScores(a: Score, b: Score): number {
  const totalA = a.total ?? -1;
  const totalB = b.total ?? -1;
  if (totalA !== totalB) return totalB - totalA;
  const confidence = CONFIDENCE_ORDER[b.confidence] - CONFIDENCE_ORDER[a.confidence];
  if (confidence) return confidence;
  if (a.coverage !== b.coverage) return b.coverage - a.coverage;
  return compareStrings(a.candidateId, b.candidateId) || compareStrings(a.market, b.market);
}

export function rankCandidates(entries: RankingEntry[]): RankedCandidate[] {
  for (const entry of entries) {
    if (entry.candidate.candidateId !== entry.score.candidateId) {
      throw new Error(`Score ${entry.score.candidateId} does not belong to candidate ${entry.candidate.candidateId}.`);
    }
  }
  return [...entries]
    .sort((a, b) => compareScores(a.score, b.score))
    .map((entry, index) => ({
      rank: index + 1,
      candidateId: entry.candidate.candidateId,
      title: entry.candidate.title,
      market: entry.score.market,
      total: entry.score.total,
      confidence: entry.score.confidence,
      coverage: entry.score.coverage,
      explanation: explainScore(entry.score, entry.candidate),
      missingData: entry.score.missingData,
      score: entry.score,
      review: entry.review ?? createPendingReview(entry.score),
    }));
}

/* ------------------------------------------------------------------ */
/* OPTIONAL: AI-written explanation port                               */
/* ------------------------------------------------------------------ */

/**
 * OPTIONAL PORT. Not connected to any AI provider in this repository.
 * An implementation may rephrase the deterministic sentences for readability.
 * It must only restate the structured evidence it is given: no new facts,
 * numbers, predictions or sales claims. Output is checked by
 * checkExplanationRestatesEvidence and discarded if it fails.
 */
export interface ExplanationWriterPort {
  rewrite(input: { title: string; score: Score; deterministicSentences: string[] }): Promise<string>;
}

const FORBIDDEN_CLAIMS = [
  /guarantee/i,
  /best[\s-]?sell(er|ing)/i,
  /\bviral\b/i,
  /will (definitely |certainly )?sell/i,
  /sell(s|ing)? out/i,
  /only \d+ left/i,
  /limited stock/i,
  /\bcustomers love\b/i,
  /\breviews?\b/i,
];

function numbersIn(text: string): string[] {
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).map((value) => String(Number(value)));
}

export function checkExplanationRestatesEvidence(text: string, deterministicSentences: string[]): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  if (!text.trim()) problems.push("Explanation is empty.");
  const allowed = new Set(numbersIn(deterministicSentences.join(" ")));
  const introduced = numbersIn(text).filter((value) => !allowed.has(value));
  if (introduced.length) problems.push(`Introduces numbers not in the evidence: ${Array.from(new Set(introduced)).join(", ")}.`);
  for (const pattern of FORBIDDEN_CLAIMS) {
    if (pattern.test(text) && !pattern.test(deterministicSentences.join(" "))) problems.push(`Contains an unsupported claim matching ${pattern}.`);
  }
  return { ok: problems.length === 0, problems };
}

export async function explainWithOptionalWriter(
  candidate: Pick<ProductCandidate, "title">,
  score: Score,
  writer?: ExplanationWriterPort,
): Promise<{ sentences: string[]; source: "deterministic" | "ai_restatement"; rejected: string[] }> {
  const deterministicSentences = explainScore(score, candidate);
  if (!writer) return { sentences: deterministicSentences, source: "deterministic", rejected: [] };
  try {
    const text = await writer.rewrite({ title: candidate.title, score, deterministicSentences });
    const check = checkExplanationRestatesEvidence(text, deterministicSentences);
    if (!check.ok) return { sentences: deterministicSentences, source: "deterministic", rejected: check.problems };
    return { sentences: [text.trim(), REVIEW_ONLY_SENTENCE], source: "ai_restatement", rejected: [] };
  } catch (error) {
    return { sentences: deterministicSentences, source: "deterministic", rejected: [`Writer failed: ${error instanceof Error ? error.message : String(error)}`] };
  }
}
