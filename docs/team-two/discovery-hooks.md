# Discovery ranking in the admin (`discovery-hooks`)

**Status:** connected, read-only. A new admin page shows the existing supplier candidates ranked by the discovery engine (`lib/discovery`, see [discovery.md](discovery.md)). Approving and rejecting work exactly as before, on the existing Product discovery page.

## For the owner, in plain language

### What you can now see

Open **Admin → Insights → Discovery Ranking**, or press **Ranked view** at the top of the Product discovery page.

For every supplier product still waiting for review you see:

- **A rank** within each market (UK and Nigeria), and a **market filter**.
- **A score from 0 to 100**, or **"No overall score"** when there is not enough evidence to give a fair one.
- **A confidence badge**: low, medium or high, written in words (not just colour).
- **Demand**: either a demand figure the engine calculated from real demand data, or **"No demand data"**. It never shows a made-up number.
- **Duplicates**: when two suppliers list what looks like the same product, they are grouped ("Merged group: 2 supplier records") and every source is kept. Near-matches are flagged as "possible duplicate".
- **"Why this score"**: open it to see the reasons in plain sentences, each factor's score and weight, the list of missing data, why the confidence is what it is, and where every piece of data came from (which feed batch, when it arrived, and the note "supplier feed, internal use").
- **A link to approve or reject** each product on the existing Product discovery page.

Products you have already approved or rejected are listed separately as "Already reviewed (not re-scored)". Records the engine cannot use (for example, a market other than GB or NG, or a currency that does not match the market) are listed under "Not ranked" with the reason.

### What it can and cannot tell you

The page says this at the top, and it matters: **Scores are decision support only, based on the supplier data entered. They do not predict sales unless demand data is supplied.**

Today Zayvi only has supplier data (cost, lead time, stock, supplier verification, and when the feed arrived). It has **no demand data** (sales ranks, sales figures) and **no landed-cost inputs** (your customer price, shipping, duty, fees). Because demand and margin are the two most important factors, the engine deliberately gives **"No overall score"** and **low confidence** for every product until that data exists. That is the honest answer, not a fault. What you can already use it for:

- spotting duplicate listings from different suppliers before you approve one;
- seeing which supplier data is old (older than 14 days lowers confidence);
- seeing what information is missing for each product;
- seeing which suppliers are verified.

It cannot tell you whether a product will sell, what to charge, or whether it is safe or legal to sell. Those stay human decisions under the [publication and approval policy](../publication-and-approval-policy.md).

### How human review still works

Nothing changes. The ranked page cannot approve, reject, price or publish anything; it has no buttons that do. To act on a product, follow its link to the Product discovery page and use the existing Approve or Reject buttons. Approval there still needs an explicit customer price and still creates a catalogue product in pending review, never a published one.

## Developer notes

| Piece | File |
|---|---|
| Adapter: admin candidate → engine `SourceRecord` + `CandidateObservation` | `lib/discovery/from-admin-candidates.ts` |
| Ranking builder (pure) and loader (read port) | `lib/discovery/admin-ranking.ts` |
| Admin-only read API | `app/api/admin/discovery/ranking/route.ts` (`GET`, optional `?market=GB\|NG`) |
| Page (client) and its presentational view | `app/admin/discovery/ranking/page.tsx`, `components/admin/DiscoveryRankingView.tsx` |
| Tests | `tests/discovery-admin-hooks.test.ts` (store-access runner), `tests/discovery-ranking-page.test.tsx` (storefront runner; also holds the route 401 test because `next/server` only resolves in the CommonJS bundle) |
| Fixture (made up) | `tests/fixtures/discovery/admin-candidates.json` |

**Data flow.** The route uses the same guard as its siblings (`hasAdminSession` → 401) and then reads, with `callZayviAwsApi(path)` (GET only), the same three AWS endpoints the existing page reads: `/discovery-candidates?status=all`, `/supplier-feed/batches` and `/suppliers`. Candidates are required (a failure returns the backend's status and error, like the sibling route). Batch history and the supplier list are optional: if either fails, the ranking still runs and `dataWarnings` says what is missing. Then: adapt → `deduplicateObservations` → `scoreCandidate` per market → `rankCandidates`. The response is `no-store`.

**Adapter rules.**
- Provenance: `sourceKind: "supplier_feed"`, `sourceName: "Supplier feed: <supplier>"`, `sourceRef: "supplier-feed-batch:<id> (<sourceReference>)"` when the candidate is found in a batch's `acceptedDetails` (by candidate id, or by same supplier + `externalProductId`; latest batch wins), otherwise `"discovery-candidate:<id> (feed batch not found)"`. `retrievedAt` is the batch `createdAt`, else the candidate `updatedAt` (a review action can change `updatedAt` without new supplier data, so the batch time is preferred). `licenceNote: "supplier feed, internal use"`. Every raw field is kept in `rawMetrics`.
- Nothing is invented: `null` stays `null`; no GTIN, brand or demand is added; an unrecognised stock value becomes `unknown` for scoring but the raw value is kept. Unknown markets and currency mismatches are not imported and are reported in `notRanked`.
- Supplier verification is taken only when it is `verified`, `pending` or `unverified`; anything else is left as missing.

**Status handling.** Every admin record takes part in deduplication, so a pending item that duplicates an approved one is shown in the same group. Groups with no `pending_review` member are not scored; their records appear in `alreadyReviewed`. No engine review decision is created or returned.

**Response shape** (`AdminRankingResponse`): `reviewRequired: true`, `readOnly: true`, `disclaimer`, `generatedAt`, `scoringVersion`, `market`, `items[]` (rank, market, title, `score` 0–100 or `null`, `confidence`, `coverage`, `confidenceReasons`, `factors[]` with evidence and missing fields, `missingData`, `demandDataAvailable`, `explanation`, `duplicateGroup` with members and full provenance, `pendingAdminCandidateIds`, `reviewHref`, `reviewRequired: true`), `alreadyReviewed[]`, `notRanked[]`, `dataWarnings[]`. It includes supplier cost (in `rawMetrics`), so it must stay admin-only.

**Read-only guarantees, tested.** The loader's port has a single `get` method; a test asserts only the three read paths are called with no method or body. A source check asserts the new files contain no `/approve` or `/reject` path, no `method:` or write verbs, and no publish or review-decision calls, and that the route exports only `GET`, `runtime` and `dynamic` with the auth guard first.

**Existing files edited (minimal).**
- `app/admin/discovery/page.tsx`: one line, a "Ranked view" link in the page heading. Its review-first notice still says "candidate scoring are not yet connected"; that sentence is now slightly out of date, but it was left alone to keep the edit to one line. Same for the description in `components/admin/StoreBuildStatus.tsx`. Team One may want to update both.
- `components/admin/admin-navigation.ts`: one entry, "Discovery Ranking", under Insights. The existing child-route rule keeps "Product Discovery" from also highlighting.
- `scripts/test-store-access.mjs`, `scripts/test-storefront.mjs`: test files registered at the end of the lists.

The existing candidate cards have no anchor ids, so the review link goes to the Product discovery page rather than to the exact card. Adding `id={candidate.id}` to each card would allow deep links; that was not done, to avoid restructuring the page.

## What a future real data source would add

Each of these is an owner decision (cost, credentials, licence terms); none is connected.

- **Demand data** (Zayvi's own weekly sales per product and market, or a licensed marketplace ranking feed): turns on the demand and trend factors, the forecast, and the "Demand factor" column. This is what makes an overall score possible.
- **Landed-cost inputs per market** (intended customer price, shipping, duty, fees, and a dated FX rate for cross-currency suppliers): turns on the margin factor, the other required factor for an overall score.
- **Transit days per market** from carriers or observed deliveries: turns on delivery feasibility.
- **Supplier performance history** (on-time dispatch, defects, cancellations over at least 20 orders): completes supplier reliability.
- **Barcodes (GTIN) in supplier feeds**: more reliable duplicate detection than title matching.
- **Competitor prices and seller counts** from a licensed source: turns on competition and price pressure.

To connect one, pass it to `scoreCandidate` as `context`, `forecast` or extra imports in `buildAdminDiscoveryRanking`; keep credentials server-side and add a data-registry entry for the source.

## Limits

- Scores are computed on each request and not stored. The proposed tables in [discovery.md](discovery.md) would be needed to keep history.
- Weights and thresholds are the engine's starting defaults and are not calibrated against real sales.
- Fuzzy title matching can be wrong; groups are shown for a person to check.
- The page was rendered in a browser only against a local dev server with made-up secrets and fixture data; the real AWS data path was exercised only up to the point where AWS credentials are needed.
