import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import * as discovery from '../lib/discovery';
import {
  buildCandidates,
  checkExplanationRestatesEvidence,
  createMarketplaceRankingConnector,
  createPendingReview,
  createSupplierFeedConnector,
  explainWithOptionalWriter,
  forecastDemand,
  rankCandidates,
  recordReviewDecision,
  scoreCandidate,
  ReviewDecisionError,
  type MarketContext,
  type ProductCandidate,
  type SupplierReliabilityEvidence,
  type WeeklyPoint,
} from '../lib/discovery';

const fixture = (name: string) => readFileSync(join(process.cwd(), 'tests/fixtures/discovery', name), 'utf8');
const RETRIEVED = '2026-12-01T08:00:00Z';
const NOW = '2026-12-01T12:00:00Z';

function candidates(): ProductCandidate[] {
  const licenceNote = 'Fixture data for tests.';
  const feed = createSupplierFeedConnector({sourceName: 'Northfield feed', licenceNote, supplierId: 'sup-northfield', supplierName: 'Northfield Wholesale', market: 'GB'});
  const bright = createSupplierFeedConnector({sourceName: 'Brightway feed', licenceNote, supplierId: 'sup-brightway', supplierName: 'Brightway Trading', market: 'GB'});
  const rank = createMarketplaceRankingConnector({sourceName: 'Marketplace ranking', licenceNote});
  return buildCandidates([
    feed.parse({format: 'csv', body: fixture('supplier-feed-northfield-gb.csv'), sourceRef: 'northfield.csv', retrievedAt: RETRIEVED}),
    bright.parse({format: 'json', body: fixture('supplier-feed-brightway-gb.json'), sourceRef: 'brightway', retrievedAt: RETRIEVED}),
    rank.parse({format: 'json', body: fixture('marketplace-ranking-gb.json'), sourceRef: 'ranking', retrievedAt: RETRIEVED}),
  ]);
}
const byGtin = (gtin: string) => candidates().find(item => item.identifiers.gtins.includes(gtin)) as ProductCandidate;

const context: MarketContext = {
  intendedPrice: 12.49,
  transitDays: 2,
  economics: {currency: 'GBP', inputs: {
    customerPrice: 12.49, salesTaxRate: 0.2, priceIncludesSalesTax: true, sellerCollectsSalesTax: true,
    supplierUnitCost: 4.2, inboundShipping: 0.6, customsDuty: 0, importTax: 0, fulfilmentAndPackaging: 1.2,
    paymentFeeRate: 0.015, paymentFixedFee: 0.2, platformFeeRate: 0, marketingCostPerOrder: 1, returnsAllowance: 0.3,
  }},
};
const supplierEvidence: SupplierReliabilityEvidence[] = [
  {supplierId: 'sup-northfield', verificationStatus: 'verified', observedOrders: 50, onTimeDispatchRate: 0.96, defectRate: 0.01, cancellationRate: 0.02},
];
function rngSeries(): WeeklyPoint[] {
  let state = 7;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  return Array.from({length: 78}, (_, t) => ({
    weekStart: new Date(Date.UTC(2025, 0, 6) + t * 7 * 864e5).toISOString().slice(0, 10),
    value: Math.max(0, 100 + 0.8 * t + 25 * Math.sin((2 * Math.PI * t) / 13) + 6 * (random() - 0.5)),
  }));
}
const forecast = forecastDemand(rngSeries());

test('a fully evidenced candidate scores with high confidence and a per-factor breakdown', () => {
  const score = scoreCandidate({candidate: byGtin('05012345678900'), market: 'GB', now: NOW, context, supplierEvidence, forecast});
  assert.equal(score.coverage, 100);
  assert.deepEqual(score.missingData, []);
  assert.equal(score.confidence, 'high', score.confidenceReasons.join(' '));
  assert.ok(score.total !== null && score.total >= 0 && score.total <= 100);
  assert.equal(score.factors.length, 7);
  const sum = score.factors.reduce((total, item) => total + item.weightedContribution, 0);
  assert.ok(Math.abs(sum - (score.total as number)) <= 1);
  for (const factor of score.factors) assert.ok(factor.score !== null && factor.evidenceIds.length > 0, factor.factor);
  assert.equal(score.scoredAt, '2026-12-01T12:00:00.000Z');
});

test('missing data lowers confidence and is listed, never filled in', () => {
  const full = scoreCandidate({candidate: byGtin('05012345678900'), market: 'GB', now: NOW, context, supplierEvidence, forecast});
  const bare = scoreCandidate({candidate: byGtin('05012345678900'), market: 'GB', now: NOW});
  assert.ok(['low', 'medium'].includes(bare.confidence));
  assert.notEqual(bare.confidence, full.confidence);
  for (const factor of ['margin', 'trend', 'supplierReliability', 'delivery'] as const) {
    assert.equal(bare.factors.find(item => item.factor === factor)?.score, null, factor);
  }
  assert.ok(bare.missingData.some(item => item.startsWith('margin: landed cost')));
  assert.ok(bare.missingData.includes('trend: weekly demand history'));
  assert.ok(bare.missingData.some(item => item.includes('transit days to GB')));
  assert.match(bare.confidenceReasons.join(' '), /Critical evidence missing: margin/);
  // A candidate with almost nothing gets no total at all.
  const mat = candidates().find(item => item.identifiers.gtins.includes('00601234567897')) as ProductCandidate;
  const matScore = scoreCandidate({candidate: mat, market: 'GB', now: NOW});
  assert.equal(matScore.total, null);
  assert.equal(matScore.confidence, 'low');
  // Even one missing sub-field prevents high confidence.
  const noPrice = scoreCandidate({candidate: byGtin('05012345678900'), market: 'GB', now: NOW, context: {...context, intendedPrice: undefined}, supplierEvidence, forecast});
  assert.equal(noPrice.coverage, 100);
  assert.equal(noPrice.confidence, 'medium');
  assert.ok(noPrice.missingData.includes('competition: intended customer price'));
});

test('cost inputs in the wrong currency are treated as missing, not converted', () => {
  const score = scoreCandidate({candidate: byGtin('05012345678900'), market: 'GB', now: NOW, context: {...context, economics: {...context.economics!, currency: 'NGN'}}, supplierEvidence, forecast});
  assert.equal(score.factors.find(item => item.factor === 'margin')?.score, null);
  assert.ok(score.missingData.some(item => item.includes('explicit FX conversion record')));
});

test('stale data lowers confidence; the stale age is configurable', () => {
  const later = '2026-12-31T12:00:00Z';
  const stale = scoreCandidate({candidate: byGtin('05012345678900'), market: 'GB', now: later, context, supplierEvidence, forecast});
  assert.equal(stale.staleSources.length, 3);
  assert.equal(stale.confidence, 'medium');
  assert.match(stale.confidenceReasons.join(' '), /older than 336 hours/);
  assert.ok((stale.factors.find(item => item.factor === 'freshness')?.score ?? 100) < 10);
  const tolerant = scoreCandidate({candidate: byGtin('05012345678900'), market: 'GB', now: later, context, supplierEvidence, forecast, config: {staleAfterHours: 60 * 24}});
  assert.equal(tolerant.staleSources.length, 0);
  assert.equal(tolerant.confidence, 'high');
});

test('weights are configurable and validated', () => {
  const candidate = byGtin('05012345678900');
  const marginOnly = scoreCandidate({candidate, market: 'GB', now: NOW, context, supplierEvidence, forecast,
    config: {weights: {demand: 0, trend: 0, competition: 0, margin: 1, supplierReliability: 0, delivery: 0, freshness: 0}}});
  assert.equal(marginOnly.total, Math.round(marginOnly.factors.find(item => item.factor === 'margin')?.score as number));
  assert.throws(() => scoreCandidate({candidate, market: 'GB', now: NOW, config: {weights: {...discovery.DEFAULT_DISCOVERY_WEIGHTS, demand: -1}}}), /non-negative/);
});

test('a forecast that is not better than baseline caps the score confidence', () => {
  const weak = forecastDemand(rngSeries().slice(0, 7));
  assert.equal(weak.notBetterThanBaseline, true);
  const score = scoreCandidate({candidate: byGtin('05012345678900'), market: 'GB', now: NOW, context, supplierEvidence, forecast: weak});
  assert.notEqual(score.confidence, 'high');
  assert.match(score.confidenceReasons.join(' '), /not better than a naive baseline/);
});

test('ranking is ordered by score with a stable tie-break and plain-language explanations', () => {
  const all = candidates();
  const entries = all.map(candidate => ({candidate, score: scoreCandidate({candidate, market: 'GB', now: NOW, context, supplierEvidence, forecast})}));
  const ranked = rankCandidates(entries);
  const again = rankCandidates([...entries].reverse());
  assert.deepEqual(again.map(item => item.candidateId), ranked.map(item => item.candidateId));
  ranked.forEach((item, index) => assert.equal(item.rank, index + 1));
  for (let i = 1; i < ranked.length; i += 1) assert.ok((ranked[i - 1].total ?? -1) >= (ranked[i].total ?? -1));
  const top = ranked[0];
  assert.match(top.explanation[0], /scores \d+ out of 100 for United Kingdom/);
  assert.ok(top.explanation.some(sentence => /Sales rank \d+ of 500/.test(sentence)));
  assert.match(top.explanation[top.explanation.length - 1], /does not approve, price or list/);
  assert.equal(top.review.status, 'pending');
  // Identical scores tie-break by candidate id.
  const a = entries[0];
  const tie = rankCandidates([{candidate: {...a.candidate, candidateId: 'cand_b'}, score: {...a.score, candidateId: 'cand_b'}}, {candidate: {...a.candidate, candidateId: 'cand_a'}, score: {...a.score, candidateId: 'cand_a'}}]);
  assert.deepEqual(tie.map(item => item.candidateId), ['cand_a', 'cand_b']);
});

test('optional AI explanations must only restate the structured evidence', async () => {
  const candidate = byGtin('05012345678900');
  const score = scoreCandidate({candidate, market: 'GB', now: NOW, context, supplierEvidence, forecast});
  const plain = await explainWithOptionalWriter(candidate, score);
  assert.equal(plain.source, 'deterministic');
  const invents = await explainWithOptionalWriter(candidate, score, {rewrite: async () => 'A guaranteed best seller with 9999 sales a week!'});
  assert.equal(invents.source, 'deterministic');
  assert.ok(invents.rejected.length >= 2);
  const faithful = await explainWithOptionalWriter(candidate, score, {rewrite: async () => `It scores ${score.total} out of 100 with ${score.confidence} confidence.`});
  assert.equal(faithful.source, 'ai_restatement');
  const failing = await explainWithOptionalWriter(candidate, score, {rewrite: async () => { throw new Error('offline'); }});
  assert.equal(failing.source, 'deterministic');
  assert.equal(checkExplanationRestatesEvidence('Customers love it', ['x']).ok, false);
});

test('only a human reviewer with an id can approve; system actors can only ask for evidence', () => {
  const score = scoreCandidate({candidate: byGtin('05012345678900'), market: 'GB', now: NOW});
  const pending = createPendingReview(score);
  assert.equal(pending.status, 'pending');
  assert.equal(pending.reviewerId, null);
  const later = '2026-12-02T09:00:00Z';
  assert.throws(() => recordReviewDecision(pending, {status: 'approved', actor: {kind: 'system', systemId: 'ranker'}, decidedAt: later}), ReviewDecisionError);
  assert.throws(() => recordReviewDecision(pending, {status: 'approved', actor: {kind: 'human', reviewerId: '  '}, decidedAt: later}), /human reviewer with a reviewer id/);
  assert.throws(() => recordReviewDecision(pending, {status: 'approved', actor: undefined as never, decidedAt: later}), /needs an actor/);
  assert.throws(() => recordReviewDecision(pending, {status: 'rejected', actor: {kind: 'human', reviewerId: 'admin-1'}, decidedAt: later}), /reason is required/);
  assert.throws(() => recordReviewDecision(pending, {status: 'approved', actor: {kind: 'human', reviewerId: 'admin-1'}, decidedAt: '2026-11-01T00:00:00Z'}), /before the previous decision/);
  const asked = recordReviewDecision(pending, {status: 'needs_more_evidence', actor: {kind: 'system', systemId: 'ranker'}, reason: 'Margin inputs missing.', decidedAt: later});
  assert.equal(asked.reviewerId, null);
  const approved = recordReviewDecision(asked, {status: 'approved', actor: {kind: 'human', reviewerId: 'admin-1'}, reason: 'Evidence checked.', decidedAt: '2026-12-03T09:00:00Z'});
  assert.equal(approved.status, 'approved');
  assert.equal(approved.reviewerId, 'admin-1');
  assert.deepEqual(approved.history.map(item => item.status), ['pending', 'needs_more_evidence']);
});

test('no discovery function or result exposes a publish action', () => {
  const exported = Object.keys(discovery);
  assert.ok(exported.length > 10);
  assert.deepEqual(exported.filter(name => /publish|list(ing)?Product|go.?live/i.test(name)), []);
  assert.ok(!discovery.REVIEW_STATUSES.some(status => /publish/i.test(status)));
  const all = candidates();
  const ranked = rankCandidates(all.map(candidate => ({candidate, score: scoreCandidate({candidate, market: 'GB', now: NOW, context, supplierEvidence, forecast})})));
  const approved = recordReviewDecision(ranked[0].review, {status: 'approved', actor: {kind: 'human', reviewerId: 'admin-1'}, decidedAt: '2026-12-02T09:00:00Z'});
  const keys = new Set<string>();
  const walk = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) { keys.add(key); walk(item); }
  };
  walk([ranked, approved, all]);
  assert.deepEqual([...keys].filter(key => /publish/i.test(key)), []);
  for (const candidate of all) assert.equal(candidate.status, 'pending_review');
});
