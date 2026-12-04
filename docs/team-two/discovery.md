# Product discovery engine (`lib/discovery`)

**Status:** library and tests only. It is not connected to any live page, database, supplier or marketplace. Nothing in it can publish a product.

**Update:** a read-only ranked view of the existing admin candidates now uses this library. See [discovery-hooks.md](discovery-hooks.md).

## What it is, in plain language

Zayvi's goal is to find products that are likely to sell in the UK and Nigeria, rank them with evidence, and forecast demand. This package does that work as a set of checkable steps:

1. **Import.** Read product data from a supplier feed or a marketplace "best sellers" list. Every row keeps where it came from, when it was fetched, and what the licence or terms allow.
2. **Remove duplicates.** The same product often shows up from several suppliers and listings. The engine merges them using barcodes (GTIN/UPC/EAN), supplier SKUs and near-identical titles, and keeps every source.
3. **Forecast.** From weekly sales (or another weekly demand figure), it works out whether demand is rising or falling, whether there is a repeating seasonal pattern, and what the next weeks might look like, with a range.
4. **Check the forecast honestly.** It replays history to see whether the forecast would have beaten a simple "same as last time" guess. If not, it says so and marks the forecast low confidence.
5. **Score.** Each product gets a 0 to 100 score per market, broken down into seven factors, with a confidence level (low, medium or high) and a list of what data is missing.
6. **Rank and explain.** Products are listed best first, each with plain sentences explaining the score.
7. **Human review.** A person decides: approve, reject, or ask for more evidence. Only a named human reviewer can approve. Approval only means "move into the existing catalogue review". Pricing, compliance and publication stay separate decisions under [`docs/publication-and-approval-policy.md`](../publication-and-approval-policy.md).

The score is a ranking aid for reviewers. It is not proof that a product will sell, and it is not the market-readiness rating in `lib/market-assessment.ts`.

## How it fits with what already exists

| Existing piece | How discovery relates |
|---|---|
| Admin → Product Discovery page (`app/admin/discovery/page.tsx`) | Today the page lists supplier-feed candidates from the AWS API with simple quality flags (missing image, unknown stock, possible duplicate by SKU or name). Discovery can later add a score, confidence, missing-data list and explanation next to each candidate. It is **not wired in yet**. The page's own Approve/Reject buttons and APIs are unchanged. |
| Supplier Feed API (`docs/integrations/supplier-feed-api.md`) | `createSupplierFeedConnector` reads the same item fields (`externalProductId`, `supplierSku`, `name`, `currency`, `unitCost`, `leadTimeDays`, `stockStatus`, ...) as CSV or JSON, plus two optional fields, `gtin` and `brand`. It enforces the same currency rule (GB → GBP, NG → NGN). |
| Supplier Inventory Sync API | Stock states (`unknown`, `in_stock`, `limited`, `out_of_stock`, `preorder`) and the "supplier + SKU" matching rule are reused. |
| `lib/commerce-intelligence.ts` | Markets (`INITIAL_MARKETS`), `MarketCostInputs` and `calculateMarketEconomics` are reused for the margin factor. No cost maths is duplicated. |
| `lib/market-assessment.ts`, `lib/market-publication-policy.ts` | Untouched. Discovery comes *before* them: it decides what is worth reviewing, they decide readiness and publication. |

## How a developer uses it

```ts
import {
  createSupplierFeedConnector, createMarketplaceRankingConnector, fixtureSourcePort, runImport,
  buildCandidates, forecastDemand, scoreCandidate, rankCandidates, recordReviewDecision,
} from "@/lib/discovery";

const feed = createSupplierFeedConnector({
  sourceName: "Acme feed", licenceNote: "Supplier agreement 2026, internal use",
  supplierId: "sup-1", supplierName: "Acme", market: "GB",
});
const imported = await runImport(feed, fixtureSourcePort({ format: "csv", body, sourceRef: "acme.csv", retrievedAt }));
const candidates = buildCandidates([imported]);

const forecast = forecastDemand(weeklySales);            // [{ weekStart: "2026-01-05", value: 42 }, ...]
const score = scoreCandidate({ candidate, market: "GB", now, context, supplierEvidence, forecast });
const ranked = rankCandidates([{ candidate, score }]);    // ranked[0].explanation is plain sentences

const decision = recordReviewDecision(ranked[0].review, {
  status: "approved", actor: { kind: "human", reviewerId: adminUserId }, reason: "Checked", decidedAt,
});
```

Every function is pure: the current time (`now`, `retrievedAt`, `decidedAt`) is passed in, so the same input always gives the same output. That is what makes imports repeatable.

### Connecting a real source later

Write a class that implements `RawSourcePort` (`read(): Promise<{ format, body, sourceRef, retrievedAt }>`). Keep credentials server-side. Then pass it to `runImport` with one of the connectors, or write a new `DiscoveryConnector`. No real connector exists in this package.

## Scoring factors and weights

Weights are defaults and can be changed per call (`config.weights`). They are relative, so they need not add to 100.

| Factor | Default weight | How it is scored (0–100) | Missing when |
|---|---|---|---|
| Demand | 25 | Sales rank on a list (rank 1 ≈ 100, falling on a log scale), and weekly units **only if the source states them** (200/week = 100). Averaged. | No rank and no stated units |
| Trend | 15 | From the forecast's trend test. Not significant → 50 (neutral). Significant → 50 ± 50 at ±5% weekly growth. | No weekly history, or fewer than 6 weeks |
| Competition / price pressure | 10 | Fewer competing sellers is better (30+ sellers = 0). Intended price at or below competitors' median = 100, 50% above = 0. | No seller count and no price comparison |
| Margin | 20 | Contribution margin from `calculateMarketEconomics` after landed cost and fees. 30% margin = 100; zero or negative contribution = 0. | No cost inputs, or inputs in the wrong currency (an explicit FX record is required) |
| Supplier reliability | 10 | Verified 100, pending 50, unverified 0; plus on-time × (1 − defects) × (1 − cancellations) once there are 20+ observed orders. Best supplier counts. | No supplier offer, or no verification evidence |
| Delivery feasibility | 10 | Supplier lead time + transit days vs market target (defaults GB 5 days, NG 10 days; these are settings, not promised service levels). Twice the target = 0. All offers out of stock = 0. | No lead time or no transit days |
| Evidence freshness | 10 | Each source: ≤ 3 days old = 100, falling to 0 at the stale age (default 14 days). | No sources for this market |

**Overall score.** The weighted average of the factors that have data. It is **withheld** (shown as "no overall score") if demand or margin has no data, or if less than 50% of the weight has data. Without this rule, a product with almost no evidence could outrank a well-evidenced one.

**Confidence.**
- Starts at high (all weight has data), medium (70%+), or low.
- Any missing field, or missing demand/margin → at most medium.
- Any stale source (older than `staleAfterHours`, default 14 days) → down one level.
- Fewer than 2 independent sources → at most medium.
- Forecast not better than baseline → at most medium for the product score (the forecast itself is low).
- No overall score → low.

Every missing field is listed in `missingData`. Nothing is guessed or filled in.

## Duplicate detection

- Barcodes are cleaned, checked with the GS1 check digit, and compared as 14 digits, so a UPC-A, an EAN-13 and a GTIN-14 for the same item match. Invalid barcodes are ignored and listed.
- Same supplier + same SKU (spaces, dashes and case ignored) → same product.
- Same supplier + same supplier product reference → same product.
- Otherwise titles are cleaned (lower case, no punctuation, "500 ml" → "500ml", small words dropped) and compared with a letter-pair similarity score. **0.85 or higher** merges, if brands agree (or one is missing) and the barcodes do not conflict. **0.70 to 0.85** is not merged but listed as a "possible duplicate" for a person to check. Different valid barcodes are never merged.
- A merge keeps every source record and observation, plus a log of why it merged.

## Forecasting

- **Trend:** straight-line fit with a t test (default 5% significance).
- **Seasonality:** checks for repeating patterns every 4, 13 or 52 weeks in the week-on-week changes. Needs at least two full cycles.
- **Method:** Holt-Winters (additive) when a seasonal pattern is found and there are two full seasons plus two weeks; Holt (trend only) when there is no season and 8+ weeks; otherwise "seasonal naive" (repeat the last cycle, or the last week).
- **Ranges:** 80% and 95% prediction intervals, approximate, clipped at zero.
- **Backtest:** walk-forward. At each past week the model is refitted on earlier weeks only and compared with the actual figure. MAE, MAPE and sMAPE are reported for the model and for the naive baseline.
- **Rule:** if the model is not strictly better than the naive baseline (worse, equal, not testable, or the model *is* the baseline), the result is flagged `not_better_than_baseline` and confidence is capped at **low**.

The series must be weekly with no gaps. Missing weeks are refused, not filled with zero; send a zero only if sales were truly zero.

## Explanations and the optional AI port

Explanations are generated from the score's own evidence, for example: *"Delivery feasibility scored 100: About 4 days to customer (2 supplier lead + 2 transit) against a 5-day target."*

`ExplanationWriterPort` is an **optional, unconnected** hook for an AI model to rephrase these sentences. The rewrite is thrown away, and the plain version used, if it adds any number not in the evidence or makes sales claims such as "guaranteed", "best seller", "viral", "limited stock" or mentions reviews.

## Review rules

- Statuses: `pending`, `approved`, `rejected`, `needs_more_evidence`.
- Approve or reject: a human with a reviewer id only.
- Automated (system) actors may only ask for more evidence.
- Reject and "needs more evidence" need a reason.
- Decisions cannot be back-dated before the previous one; history is kept.
- There is no "publish" status, field or function anywhere in `lib/discovery` (a test checks this).

## Proposed database schema (design only, no migration)

Tenant-scoped, following `docs/global-commerce-data-model.md` (UUID keys, UTC timestamps, market codes, row-level security on `tenant_id`). This is a proposal for Team One to review; no SQL migration has been added.

| Table | Key columns | Notes |
|---|---|---|
| `discovery_import_runs` | id, tenant_id, connector, source_ref, retrieved_at, payload_checksum, accepted_count, rejected_count, rejection_details jsonb | Unique (tenant_id, connector, payload_checksum) makes re-imports idempotent |
| `discovery_source_records` | id, tenant_id, import_run_id, record_key, source_name, source_kind, source_ref, retrieved_at, observed_at, licence_note, raw_metrics jsonb | Unique (tenant_id, record_key). Never updated, only added |
| `discovery_candidates` | id, tenant_id, candidate_key, title, normalised_title, brand, normalised_brand, category, status | `status` check: `pending_review` only |
| `discovery_candidate_identifiers` | candidate_id, kind (`gtin`, `supplier_sku`, `supplier_ref`, `listing_ref`), value | Unique (tenant_id, kind, value) |
| `discovery_observations` | id, candidate_id, source_record_id, market_code, offer jsonb, demand jsonb | One per imported row |
| `discovery_merge_log` | candidate_id, reason, observation_a, observation_b, similarity, created_at | Audit of merges; supports un-merge later |
| `discovery_demand_weeks` | candidate_id, market_code, metric, week_start date, value numeric, source_record_id | Unique (candidate_id, market_code, metric, week_start) |
| `discovery_forecasts` | id, candidate_id, market_code, method, parameters jsonb, points jsonb, backtest jsonb, flags text[], confidence, created_at | Immutable snapshot |
| `discovery_scores` | id, candidate_id, market_code, scoring_version, config jsonb, scored_at, total smallint null, coverage numeric, confidence, factors jsonb, missing_data jsonb, stale_sources jsonb, forecast_id | Immutable snapshot |
| `discovery_evidence` | id, score_id, factor, statement, value, unit, source_record_ids uuid[] | |
| `discovery_review_decisions` | id, candidate_id, market_code, score_id, status, actor_kind, reviewer_user_id, system_id, reason, decided_at | Append-only. Check: status in (`approved`,`rejected`) requires actor_kind = `human` and reviewer_user_id not null. No publish column |

An approved candidate would then be handed to the existing candidate approval flow (`/api/admin/discovery/candidates/:id/approve`), which already requires an explicit customer price and leaves publication as a separate step.

## Real data this needs (owner decisions)

The engine is only as good as its inputs. None of these are connected, and each needs the owner's decision on cost, credentials and terms:

- **Supplier feeds:** already possible through the Supplier Feed API. Ask suppliers to include barcodes (GTIN) where they have them.
- **Zayvi's own weekly sales, by product and market:** the most trustworthy demand signal for forecasting once orders exist.
- **Marketplace best-seller or sales-rank data:** only through an official API or licensed data provider whose terms allow this commercial use. Do not scrape sites whose terms forbid it.
- **Search or interest trend data:** again only from a provider whose terms allow commercial use.
- **Landed cost inputs:** shipping quotes, duty and tax rates from dated, authoritative sources, and a timestamped FX rate for cross-currency suppliers.
- **Transit times per market** from carriers or observed deliveries.
- **Supplier performance history** (on-time dispatch, defects, cancellations) from Zayvi's own fulfilment records.

Each source should get a data-registry entry (owner, licence, permitted use, retention), as the strategy blueprint (section 7) requires.

## Honest limits

- **Fixtures prove the code behaves as designed, not that any product will sell.** The test products and suppliers are made up.
- **Weights and thresholds are starting guesses.** They must be calibrated against real outcomes (what actually sold, at what margin) before anyone relies on them.
- **Forecasts need real history.** With under a year of data, yearly seasonality cannot be seen; with under 8 weeks the model falls back to the naive method, and with under 12 weeks (or under two seasons plus 6 weeks when a season is found) it cannot be backtested; both cases are marked low confidence.
- The trend test assumes week-to-week noise is independent; real sales often are not, so "significant" can be over-confident. The baseline backtest is the safeguard.
- Prediction intervals are approximate (they assume roughly normal errors).
- Title matching compares every pair, which is fine for thousands of products but will need blocking (for example by category or brand) at larger scale. Fuzzy matches can be wrong; possible duplicates are shown for human checking.
- Compliance, product safety and legal restrictions are **not** scored here. They remain hard gates in the publication policy.
- No currency conversion is done; mismatched currencies are treated as missing data.

## Files

- `lib/discovery/` — `types.ts`, `connectors.ts`, `dedupe.ts`, `forecast.ts`, `scoring.ts`, `ranking.ts`, `review.ts`, `util.ts`, `index.ts`
- `tests/discovery-import-dedupe.test.ts`, `tests/discovery-forecast.test.ts`, `tests/discovery-scoring-review.test.ts` (run by `npm run test:store-access`)
- `tests/fixtures/discovery/` — small made-up supplier feeds, a marketplace ranking snapshot and a short weekly series
