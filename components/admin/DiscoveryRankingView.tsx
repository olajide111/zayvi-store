import Link from "next/link";
import { useState, type ReactNode } from "react";

import AdminPageHeading, { adminAction } from "@/components/admin/AdminPageHeading";
import type { AdminRankingResponse, RankedItem } from "@/lib/discovery/admin-ranking";
import { DIRECTION_TEXT } from "@/components/admin/SearchInterestPanel";
import { interestForProduct, summariseInterest, type SearchInterest } from "@/lib/discovery/search-interest";

export type RankingMarketFilter = "all" | "GB" | "NG";
export type RankingSort = "rank" | "margin";

const CURRENCY_SYMBOL: Record<string, string> = { GBP: "£", NGN: "₦" };

/** Highest estimated margin first; products with no estimate go last. Ties keep the engine order. */
export function sortRankedItems(items: RankedItem[], sort: RankingSort): RankedItem[] {
  if (sort !== "margin") return items;
  return [...items].sort((a, b) => (b.marginEstimate?.marginPercent ?? -Infinity) - (a.marginEstimate?.marginPercent ?? -Infinity));
}

function marginCell(item: RankedItem) {
  const estimate = item.marginEstimate;
  if (!estimate) return <span className="text-[#52635b]">Not calculated. Save cost settings for this market.</span>;
  const symbol = CURRENCY_SYMBOL[estimate.currency] ?? "";
  const loses = estimate.profitPerSale <= 0;
  return (
    <>
      <span className={`block font-semibold ${loses ? "text-red-800" : ""}`}>
        {estimate.profitPerSale < 0 ? "-" : ""}{symbol}{Math.abs(estimate.profitPerSale).toFixed(2)} per sale ({estimate.marginPercent}%)
        {loses ? " — loses money" : ""}
      </span>
      <span className="block text-xs text-[#52635b]">
        Cost {symbol}{estimate.supplierCost.toFixed(2)}, planned price {symbol}{estimate.plannedPrice.toFixed(2)}
      </span>
    </>
  );
}

function interestCell(item: RankedItem, saved: SearchInterest[]) {
  const match = interestForProduct(item.title, saved);
  if (!match) return <span className="text-[#52635b]">Not added</span>;
  const summary = summariseInterest(match.points);
  const change = summary.changePercent === null ? "" : ` (${summary.changePercent > 0 ? "+" : ""}${Math.round(summary.changePercent)}% vs the 4 weeks before)`;
  return (
    <>
      <span className="block font-semibold">{DIRECTION_TEXT[summary.direction]}{change}</span>
      <span className="block text-xs text-[#52635b]">Searches for "{match.term}", not sales</span>
    </>
  );
}

export const RANKING_PAGE_DISCLAIMER =
  "Scores are decision support only, based on the supplier data entered. They do not predict sales unless demand data is supplied.";

const MARKET_NAMES: Record<string, string> = { GB: "United Kingdom", NG: "Nigeria" };
const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#215241]";

const CONFIDENCE_STYLE: Record<RankedItem["confidence"], { text: string; className: string; mark: string }> = {
  high: { text: "High confidence", className: "border-emerald-300 bg-emerald-50 text-emerald-900", mark: "●●●" },
  medium: { text: "Medium confidence", className: "border-blue-300 bg-blue-50 text-blue-900", mark: "●●○" },
  low: { text: "Low confidence", className: "border-amber-400 bg-amber-50 text-amber-900", mark: "●○○" },
};

export function ConfidenceBadge({ level }: { level: RankedItem["confidence"] }) {
  const style = CONFIDENCE_STYLE[level];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${style.className}`}>
      <span aria-hidden="true">{style.mark}</span>
      {style.text}
    </span>
  );
}

function demandCell(item: RankedItem) {
  if (!item.demandDataAvailable) return "No demand data";
  const demand = item.factors.find((factor) => factor.factor === "demand");
  return demand && demand.score !== null ? `Demand factor ${Math.round(demand.score)} of 100` : "No demand data";
}

function duplicateCell(item: RankedItem) {
  const group = item.duplicateGroup;
  const parts: string[] = [];
  parts.push(group.size > 1 ? `Merged group: ${group.size} supplier records` : "Single supplier record");
  if (group.possibleDuplicates.length) parts.push(`Possible duplicate of ${group.possibleDuplicates.length} other product(s)`);
  if (group.members.some((member) => member.status !== "pending_review")) parts.push("Includes an already reviewed record");
  return parts;
}

function formatTime(value: string) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "Unknown time";
}

function WhyThisScore({ item }: { item: RankedItem }) {
  return (
    <details className="rounded-xl border border-gray-200 bg-[#fafbf9] p-3">
      <summary className={`cursor-pointer rounded text-xs font-semibold text-[#215241] ${focusRing}`}>
        Why this score: {item.title} ({item.market})
      </summary>
      <div className="mt-3 space-y-4 text-xs leading-5 text-[#33413a]">
        <ul className="list-disc space-y-1 pl-5">
          {item.explanation.map((sentence) => (
            <li key={sentence}>{sentence}</li>
          ))}
        </ul>

        <table className="w-full border-collapse text-left">
          <caption className="mb-1 text-left font-semibold text-[#172a21]">Factor breakdown</caption>
          <thead>
            <tr className="border-b border-gray-200">
              <th scope="col" className="py-1 pr-3">Factor</th>
              <th scope="col" className="py-1 pr-3">Weight</th>
              <th scope="col" className="py-1 pr-3">Factor score</th>
              <th scope="col" className="py-1">Evidence or missing data</th>
            </tr>
          </thead>
          <tbody>
            {item.factors.map((factor) => (
              <tr key={factor.factor} className="border-b border-gray-100 align-top">
                <th scope="row" className="py-1 pr-3 font-medium">{factor.label}</th>
                <td className="py-1 pr-3">{factor.weight}</td>
                <td className="py-1 pr-3">{factor.score === null ? "Not scored (data missing)" : `${Math.round(factor.score)} of 100`}</td>
                <td className="py-1">
                  {factor.evidence.length ? factor.evidence.join("; ") : factor.note}
                  {factor.missing.length > 0 && <span className="block text-[#7a4a00]">Missing: {factor.missing.join("; ")}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div>
          <h3 className="font-semibold text-[#172a21]">Missing data</h3>
          {item.missingData.length ? (
            <ul className="list-disc pl-5">
              {item.missingData.map((field) => (
                <li key={field}>{field}</li>
              ))}
            </ul>
          ) : (
            <p>No missing data listed.</p>
          )}
        </div>

        <div>
          <h3 className="font-semibold text-[#172a21]">Why this confidence level</h3>
          <ul className="list-disc pl-5">
            {item.confidenceReasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="font-semibold text-[#172a21]">Records in this group ({item.duplicateGroup.size})</h3>
          <ul className="list-disc pl-5">
            {item.duplicateGroup.members.map((member) => (
              <li key={member.adminCandidateId}>
                {member.title} · {member.supplierName} · {member.supplierSku ?? member.externalProductId} · status:{" "}
                {member.status.replaceAll("_", " ")}
              </li>
            ))}
          </ul>
          {item.duplicateGroup.mergeReasons.length > 0 && (
            <p className="mt-1">Merged because: {item.duplicateGroup.mergeReasons.map((reason) => reason.replaceAll("_", " ")).join(", ")}.</p>
          )}
          {item.duplicateGroup.possibleDuplicates.map((other) => (
            <p key={other.otherCandidateId} className="mt-1">
              Possible duplicate: {other.otherTitle}. {other.note}
            </p>
          ))}
        </div>

        <div>
          <h3 className="font-semibold text-[#172a21]">Where the data came from</h3>
          <ul className="list-disc pl-5">
            {item.duplicateGroup.provenance.map((source) => (
              <li key={source.recordKey}>
                {source.sourceName} · {source.sourceRef} · retrieved {formatTime(source.retrievedAt)} · {source.licenceNote}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </details>
  );
}

export default function DiscoveryRankingView({
  data,
  market,
  onMarketChange,
  loading = false,
  error = "",
  settingsPanel,
  searchInterest = [],
  sort = "rank",
  onSortChange,
}: {
  data: AdminRankingResponse | null;
  market: RankingMarketFilter;
  onMarketChange?: (market: RankingMarketFilter) => void;
  loading?: boolean;
  error?: string;
  /** Optional cost settings form, shown above the ranked list. */
  settingsPanel?: ReactNode;
  /** Saved Google Trends files; matched to products by word. Not a sales figure. */
  searchInterest?: SearchInterest[];
  sort?: RankingSort;
  onSortChange?: (sort: RankingSort) => void;
}) {
  const [search, setSearch] = useState("");
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const items = sortRankedItems(data?.items ?? [], sort).filter((item) => words.every((word) => item.title.toLowerCase().includes(word)));
  return (
    <main className="min-h-screen bg-[#f7f8f6] text-[#202923]">
      <AdminPageHeading
        section="Insights"
        title="Discovery ranking"
        description="Supplier candidates ranked by the discovery engine, with reasons. Read-only: approve or reject on the Product discovery page."
      >
        <Link href="/admin/discovery" prefetch={false} className={`${adminAction} ${focusRing}`}>
          Back to Product discovery
        </Link>
      </AdminPageHeading>

      <div className="mx-auto max-w-[1500px] space-y-5 px-4 py-5 sm:px-7 lg:px-8">
        <section aria-labelledby="ranking-notice" className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
          <h2 id="ranking-notice" className="text-sm font-semibold text-blue-900">Decision support, not a decision</h2>
          <p className="mt-1 max-w-4xl text-sm leading-6 text-blue-900">{RANKING_PAGE_DISCLAIMER}</p>
          <p className="mt-1 max-w-4xl text-sm leading-6 text-blue-900">
            Nothing on this page approves, prices or publishes a product. Every row needs a person to review it on the{" "}
            <Link href="/admin/discovery" prefetch={false} className={`font-semibold underline ${focusRing}`}>
              Product discovery page
            </Link>
            , where the existing approve and reject steps stay unchanged.
          </p>
        </section>

        {settingsPanel}

        <section aria-labelledby="ranking-table-heading" className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 id="ranking-table-heading" className="text-base font-semibold">Ranked candidates</h2>
              <p className="mt-1 text-xs text-[#52635b]" aria-live="polite">
                {loading ? "Loading ranking…" : `${items.length} product(s) awaiting review in this view`}
              </p>
            </div>
            <div className="flex flex-wrap gap-4">
            <div>
              <label htmlFor="ranking-search" className="block text-xs font-medium text-[#52635b]">Search</label>
              <input id="ranking-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search product name" className="mt-1 min-h-11 rounded-xl border border-gray-300 bg-white px-3 text-base sm:text-sm" />
            </div>
            <div>
              <label htmlFor="ranking-sort" className="block text-xs font-medium text-[#52635b]">
                Order by
              </label>
              <select
                id="ranking-sort"
                value={sort}
                onChange={(event) => onSortChange?.(event.target.value as RankingSort)}
                className={`mt-1 min-h-11 rounded-xl border border-gray-300 bg-white px-3 text-sm ${focusRing}`}
              >
                <option value="rank">Engine rank (needs demand data)</option>
                <option value="margin">Estimated margin, highest first</option>
              </select>
            </div>
            <div>
              <label htmlFor="ranking-market" className="block text-xs font-medium text-[#52635b]">
                Market
              </label>
              <select
                id="ranking-market"
                value={market}
                onChange={(event) => onMarketChange?.(event.target.value as RankingMarketFilter)}
                className={`mt-1 min-h-11 rounded-xl border border-gray-300 bg-white px-3 text-sm ${focusRing}`}
              >
                <option value="all">All markets</option>
                <option value="GB">United Kingdom (GB)</option>
                <option value="NG">Nigeria (NG)</option>
              </select>
            </div>
            </div>
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {error}
            </p>
          )}

          {data?.dataWarnings.length ? (
            <ul className="mt-4 list-disc rounded-xl border border-amber-300 bg-amber-50 p-4 pl-8 text-sm text-amber-900">
              {data.dataWarnings.map((warning) => (
                <li key={warning}>Data warning: {warning}</li>
              ))}
            </ul>
          ) : null}

          {!loading && data && items.length === 0 && (
            <p className="mt-4 rounded-xl border border-dashed border-gray-300 p-6 text-sm text-[#52635b]">
              No candidates are waiting for review in this market.
            </p>
          )}

          {items.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[980px] border-collapse text-left text-sm">
                <caption className="sr-only">
                  Discovery candidates ranked for human review. Scores are decision support only.
                </caption>
                <thead>
                  <tr className="border-b border-gray-200 text-xs text-[#52635b]">
                    <th scope="col" className="py-2 pr-3">Rank</th>
                    <th scope="col" className="py-2 pr-3">Product</th>
                    <th scope="col" className="py-2 pr-3">Market</th>
                    <th scope="col" className="py-2 pr-3">Estimated margin (best case)</th>
                    <th scope="col" className="py-2 pr-3">Score (0–100)</th>
                    <th scope="col" className="py-2 pr-3">Confidence</th>
                    <th scope="col" className="py-2 pr-3">Search interest</th>
                    <th scope="col" className="py-2 pr-3">Demand</th>
                    <th scope="col" className="py-2 pr-3">Duplicates</th>
                    <th scope="col" className="py-2">Human review</th>
                  </tr>
                </thead>
                {items.map((item) => (
                  <tbody key={`${item.market}-${item.candidateId}`} className="border-b border-gray-200">
                    <tr className="align-top">
                      <td className="py-3 pr-3 font-semibold">{item.rank}</td>
                      <th scope="row" className="py-3 pr-3 font-semibold">
                        {item.title}
                        <span className="block text-xs font-normal text-[#52635b]">
                          {item.coverage}% of scoring weight has data
                        </span>
                      </th>
                      <td className="py-3 pr-3">{MARKET_NAMES[item.market] ?? item.market} ({item.market})</td>
                      <td className="py-3 pr-3">{marginCell(item)}</td>
                      <td className="py-3 pr-3">
                        {item.score === null ? (
                          <span className="font-medium">No overall score</span>
                        ) : (
                          <span className="font-semibold">{item.score}</span>
                        )}
                      </td>
                      <td className="py-3 pr-3"><ConfidenceBadge level={item.confidence} /></td>
                      <td className="py-3 pr-3">{interestCell(item, searchInterest)}</td>
                      <td className="py-3 pr-3">{demandCell(item)}</td>
                      <td className="py-3 pr-3">
                        {duplicateCell(item).map((line) => (
                          <span key={line} className="block">{line}</span>
                        ))}
                      </td>
                      <td className="py-3">
                        <span className="block text-xs font-semibold">Review required</span>
                        <Link
                          href={item.reviewHref}
                          prefetch={false}
                          className={`mt-1 inline-flex min-h-11 items-center font-semibold text-[#215241] underline ${focusRing}`}
                        >
                          Approve or reject on candidates page
                          <span className="sr-only">: {item.title}</span>
                        </Link>
                      </td>
                    </tr>
                    <tr>
                      <td colSpan={10} className="pb-3">
                        <WhyThisScore item={item} />
                      </td>
                    </tr>
                  </tbody>
                ))}
              </table>
            </div>
          )}
        </section>

        {data && data.alreadyReviewed.length > 0 && (
          <section aria-labelledby="already-reviewed" className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
            <h2 id="already-reviewed" className="text-base font-semibold">Already reviewed (not re-scored)</h2>
            <p className="mt-1 text-xs text-[#52635b]">
              These candidates were already approved or rejected by a person. They are listed for context only.
            </p>
            <table className="mt-3 w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-xs text-[#52635b]">
                  <th scope="col" className="py-2 pr-3">Product</th>
                  <th scope="col" className="py-2 pr-3">Market</th>
                  <th scope="col" className="py-2 pr-3">Supplier</th>
                  <th scope="col" className="py-2">Existing decision</th>
                </tr>
              </thead>
              <tbody>
                {data.alreadyReviewed.map((item) => (
                  <tr key={`${item.market}-${item.adminCandidateId}`} className="border-b border-gray-100">
                    <th scope="row" className="py-2 pr-3 font-medium">{item.title}</th>
                    <td className="py-2 pr-3">{item.market}</td>
                    <td className="py-2 pr-3">{item.supplierName}</td>
                    <td className="py-2 capitalize">{item.status.replaceAll("_", " ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {data && data.notRanked.length > 0 && (
          <section aria-labelledby="not-ranked" className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
            <h2 id="not-ranked" className="text-base font-semibold">Not ranked</h2>
            <p className="mt-1 text-xs text-[#52635b]">
              The engine could not use these records. They can still be reviewed on the Product discovery page.
            </p>
            <ul className="mt-2 list-disc pl-5 text-sm">
              {data.notRanked.map((item) => (
                <li key={item.adminCandidateId}>
                  {item.name || item.adminCandidateId}: {item.reasons.join(" ")}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
