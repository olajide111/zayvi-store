import Link from "next/link";
import { CalendarClock, CircleCheck, Info, MoveRight, TrendingDown, TrendingUp, TriangleAlert, Unplug } from "lucide-react";

import AdminPageHeading, { adminAction } from "@/components/admin/AdminPageHeading";
import { ConfidenceBadge } from "@/components/admin/DiscoveryRankingView";
import type { ForecastTrendsResponse, MarketSeries, MetricSeries } from "@/lib/insights/forecast-trends";

/** Kept here (not imported from the lib) so the client bundle does not pull in the forecast maths. */
export const FORECAST_BADGE = "Estimate, not a promise";

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#215241]";

function formatValue(value: number, unit: string, forecast = false) {
  if (unit === "orders") {
    const rounded = forecast ? Math.round(value * 10) / 10 : value;
    return `${rounded.toLocaleString("en-GB")} ${rounded === 1 ? "order" : "orders"}`;
  }
  return new Intl.NumberFormat(unit === "NGN" ? "en-NG" : "en-GB", {
    style: "currency",
    currency: unit,
    maximumFractionDigits: forecast ? 0 : 2,
  }).format(value);
}

function formatWeek(day: string) {
  const time = Date.parse(day + "T00:00:00Z");
  return Number.isFinite(time)
    ? new Date(time).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    : day;
}

const CHART = { width: 640, height: 240, left: 64, right: 16, top: 16, bottom: 40 };

function TrendChart({ series, id }: { series: MetricSeries; id: string }) {
  const history = series.history;
  const forecast = series.forecast?.points ?? [];
  const total = history.length + forecast.length;
  if (!history.length) return null;
  const maxValue = Math.max(1, ...history.map((point) => point.value), ...forecast.map((point) => point.upper80));
  const plotWidth = CHART.width - CHART.left - CHART.right;
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const x = (index: number) => CHART.left + (total > 1 ? (index / (total - 1)) * plotWidth : plotWidth / 2);
  const y = (value: number) => CHART.top + plotHeight - (value / maxValue) * plotHeight;
  const path = (points: Array<[number, number]>) => points.map(([px, py], index) => `${index ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
  const historyPath = path(history.map((point, index) => [x(index), y(point.value)]));
  const lastIndex = history.length - 1;
  const forecastPath = forecast.length
    ? path([[x(lastIndex), y(history[lastIndex].value)], ...forecast.map((point, index) => [x(history.length + index), y(point.mean)] as [number, number])])
    : "";
  const band = forecast.length
    ? [
        ...forecast.map((point, index) => `${x(history.length + index).toFixed(1)},${y(point.upper80).toFixed(1)}`),
        ...forecast.map((point, index) => `${x(history.length + index).toFixed(1)},${y(point.lower80).toFixed(1)}`).reverse(),
      ].join(" ")
    : "";
  const ticks = [0, maxValue / 2, maxValue];
  const lastLabel = forecast.length ? forecast[forecast.length - 1].weekStart : history[lastIndex].weekStart;
  const summary = forecast.length
    ? `${history.length} weeks of history from ${formatWeek(history[0].weekStart)} to ${formatWeek(history[lastIndex].weekStart)}, then a ${forecast.length}-week estimate. Exact numbers are in the table below.`
    : `${history.length} weeks of history from ${formatWeek(history[0].weekStart)} to ${formatWeek(history[lastIndex].weekStart)}. No forecast yet. Exact numbers are in the table below.`;

  return (
    <figure className="mt-3">
      <svg
        viewBox={`0 0 ${CHART.width} ${CHART.height}`}
        className="h-auto w-full max-w-full"
        role="img"
        aria-labelledby={`${id}-title ${id}-desc`}
      >
        <title id={`${id}-title`}>{series.label}</title>
        <desc id={`${id}-desc`}>{summary}</desc>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={CHART.left} x2={CHART.width - CHART.right} y1={y(tick)} y2={y(tick)} stroke="#dfe6e1" />
            <text x={CHART.left - 6} y={y(tick) + 4} textAnchor="end" fontSize="11" fill="#52635b">
              {series.unit === "orders" ? Math.round(tick) : Math.round(tick).toLocaleString("en-GB")}
            </text>
          </g>
        ))}
        {band && <polygon points={band} fill="#d97706" fillOpacity="0.15" />}
        <path d={historyPath} fill="none" stroke="#215241" strokeWidth="2.5" />
        {history.map((point, index) => (
          <circle key={point.weekStart} cx={x(index)} cy={y(point.value)} r="3" fill="#215241" />
        ))}
        {forecastPath && <path d={forecastPath} fill="none" stroke="#92400e" strokeWidth="2.5" strokeDasharray="7 5" />}
        {forecast.length > 0 && (
          <g>
            <line x1={x(lastIndex)} x2={x(lastIndex)} y1={CHART.top} y2={CHART.top + plotHeight} stroke="#52635b" strokeDasharray="2 3" />
            <text x={x(lastIndex) + 4} y={CHART.top + 10} fontSize="11" fill="#52635b">Estimate starts</text>
          </g>
        )}
        <text x={CHART.left} y={CHART.height - 12} fontSize="11" fill="#52635b">{formatWeek(history[0].weekStart)}</text>
        <text x={CHART.width - CHART.right} y={CHART.height - 12} fontSize="11" fill="#52635b" textAnchor="end">
          {formatWeek(lastLabel)}
        </text>
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#33413a]">
        <span className="inline-flex items-center gap-2">
          <svg width="28" height="10" aria-hidden="true"><line x1="0" x2="28" y1="5" y2="5" stroke="#215241" strokeWidth="2.5" /></svg>
          Solid line: real weeks (history)
        </span>
        {forecast.length > 0 && (
          <>
            <span className="inline-flex items-center gap-2">
              <svg width="28" height="10" aria-hidden="true"><line x1="0" x2="28" y1="5" y2="5" stroke="#92400e" strokeWidth="2.5" strokeDasharray="7 5" /></svg>
              Dashed line: estimate
            </span>
            <span className="inline-flex items-center gap-2">
              <svg width="28" height="10" aria-hidden="true"><rect width="28" height="10" fill="#d97706" fillOpacity="0.15" stroke="#92400e" strokeWidth="0.5" /></svg>
              Shaded area: likely range (8 in 10 weeks should land inside)
            </span>
          </>
        )}
      </figcaption>
    </figure>
  );
}

function TrendText({ direction }: { direction: NonNullable<MetricSeries["forecast"]>["trendDirection"] }) {
  if (direction === "rising") return <><TrendingUp aria-hidden="true" className="h-4 w-4" /> Rising</>;
  if (direction === "falling") return <><TrendingDown aria-hidden="true" className="h-4 w-4" /> Falling</>;
  if (direction === "flat") return <><MoveRight aria-hidden="true" className="h-4 w-4" /> No clear rise or fall</>;
  return <>Not enough weeks to tell</>;
}

function NumbersTable({ series, id }: { series: MetricSeries; id: string }) {
  const forecast = series.forecast?.points ?? [];
  return (
    <details className="mt-3 rounded-xl border border-gray-200 bg-[#fafbf9] p-3">
      <summary className={`flex min-h-11 cursor-pointer items-center rounded text-sm font-semibold text-[#215241] ${focusRing}`}>
        Show the numbers week by week
      </summary>
      <div className="mt-2 overflow-x-auto">
        <table className="block w-full border-collapse text-left text-sm sm:table" aria-describedby={`${id}-table-note`}>
          <caption id={`${id}-table-note`} className="mb-1 text-left text-xs text-[#52635b]">
            {series.label}. Weeks start on Monday (UTC). Estimated weeks are marked &ldquo;Estimate&rdquo;.
          </caption>
          <thead className="sr-only sm:not-sr-only">
            <tr className="border-b border-gray-200 text-xs text-[#52635b]">
              <th scope="col" className="py-1 pr-3">Week starting</th>
              <th scope="col" className="py-1 pr-3">Type</th>
              <th scope="col" className="py-1 pr-3">Value</th>
              <th scope="col" className="py-1">Likely range (80%)</th>
            </tr>
          </thead>
          <tbody className="block sm:table-row-group">
            {series.history.map((point) => (
              <tr key={point.weekStart} className="mb-3 block rounded-lg border border-gray-200 p-3 sm:mb-0 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:border-gray-100 sm:p-0">
                <th scope="row" className="block pb-1 font-medium sm:table-cell sm:py-1 sm:pr-3">{formatWeek(point.weekStart)}</th>
                <td data-label="Type" className="flex justify-between gap-4 py-1 text-right before:text-left before:font-medium before:text-[#52635b] before:content-[attr(data-label)] sm:table-cell sm:py-1 sm:text-left sm:before:hidden sm:pr-3">Actual</td>
                <td data-label="Value" className="flex justify-between gap-4 py-1 text-right before:text-left before:font-medium before:text-[#52635b] before:content-[attr(data-label)] sm:table-cell sm:py-1 sm:text-left sm:before:hidden sm:pr-3 tabular-nums">{formatValue(point.value, series.unit)}</td>
                <td data-label="Likely range (80%)" className="flex justify-between gap-4 py-1 text-right before:text-left before:font-medium before:text-[#52635b] before:content-[attr(data-label)] sm:table-cell sm:py-1 sm:text-left sm:before:hidden">Not applicable</td>
              </tr>
            ))}
            {forecast.map((point) => (
              <tr key={point.weekStart} className="mb-3 block rounded-lg border border-gray-200 p-3 sm:mb-0 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:border-gray-100 sm:p-0">
                <th scope="row" className="block pb-1 font-medium sm:table-cell sm:py-1 sm:pr-3">{formatWeek(point.weekStart)}</th>
                <td data-label="Type" className="flex justify-between gap-4 py-1 text-right before:text-left before:font-medium before:text-[#52635b] before:content-[attr(data-label)] sm:table-cell sm:py-1 sm:text-left sm:before:hidden sm:pr-3">Estimate</td>
                <td data-label="Value" className="flex justify-between gap-4 py-1 text-right before:text-left before:font-medium before:text-[#52635b] before:content-[attr(data-label)] sm:table-cell sm:py-1 sm:text-left sm:before:hidden sm:pr-3 tabular-nums">{formatValue(point.mean, series.unit, true)}</td>
                <td data-label="Likely range (80%)" className="flex justify-between gap-4 py-1 text-right before:text-left before:font-medium before:text-[#52635b] before:content-[attr(data-label)] sm:table-cell sm:py-1 sm:text-left sm:before:hidden tabular-nums">
                  {formatValue(point.lower80, series.unit, true)} to {formatValue(point.upper80, series.unit, true)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function MetricPanel({ series, id }: { series: MetricSeries; id: string }) {
  const forecast = series.forecast;
  return (
    <section aria-labelledby={`${id}-heading`} className="min-w-0 rounded-xl border border-gray-200 p-4">
      <h3 id={`${id}-heading`} className="text-sm font-semibold text-[#172a21]">{series.label}</h3>

      {series.history.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-gray-300 p-4 text-sm text-[#52635b]">
          No finished week with orders in this currency yet. History appears here after the first full week (Monday to Sunday) with an order.
        </p>
      ) : (
        <TrendChart series={series} id={id} />
      )}

      {forecast ? (
        <div className="mt-3 space-y-2 text-sm text-[#33413a]">
          <p className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
              <Info aria-hidden="true" className="h-3.5 w-3.5" />
              {FORECAST_BADGE}
            </span>
            <ConfidenceBadge level={forecast.confidence} />
          </p>
          <p className="flex items-start gap-2">
            {forecast.beatBaseline ? (
              <CircleCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            ) : (
              <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            )}
            <span>
              <strong>Beat the simple guess: {forecast.beatBaseline ? "Yes" : "No"}.</strong>{" "}
              {forecast.beatBaseline
                ? "On past weeks, this forecast was closer to what really happened than simply repeating recent weeks."
                : "On past weeks, this forecast was not closer to what happened than simply repeating recent weeks. Treat it as a rough guide only."}
              {forecast.modelMae !== null && forecast.baselineMae !== null && (
                <span className="block text-xs text-[#52635b]">
                  Average miss over {forecast.backtestSteps} past weeks: forecast {formatValue(forecast.modelMae, series.unit, true)}, simple guess{" "}
                  {formatValue(forecast.baselineMae, series.unit, true)}.
                </span>
              )}
            </span>
          </p>
          <p className="inline-flex items-center gap-1.5">
            <span className="font-semibold">Direction:</span> <TrendText direction={forecast.trendDirection} />
          </p>
          <p className="text-xs text-[#52635b]">Method: {forecast.methodLabel}. {forecast.seasonalityNote}</p>
          <details className="text-xs text-[#52635b]">
            <summary className={`flex min-h-11 cursor-pointer items-center rounded font-semibold text-[#215241] ${focusRing}`}>
              Why this confidence level
            </summary>
            <ul className="list-disc pl-5">
              {forecast.confidenceReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
              <li>{forecast.trendNote}.</li>
            </ul>
          </details>
        </div>
      ) : (
        series.history.length > 0 && (
          <p className="mt-3 flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
            <CalendarClock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>History only, no forecast yet.</strong> {series.notReadyReason}{" "}
              <strong>
                {series.weeksNeeded} more full {series.weeksNeeded === 1 ? "week is" : "weeks are"} needed.
              </strong>
            </span>
          </p>
        )
      )}

      {series.history.length > 0 && <NumbersTable series={series} id={id} />}
    </section>
  );
}

function MarketSection({ market }: { market: MarketSeries }) {
  const id = `market-${market.currency.toLowerCase()}`;
  return (
    <section aria-labelledby={id} className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <h2 id={id} className="text-base font-semibold">
        {market.marketName} ({market.currency})
      </h2>
      <p className="mt-1 text-xs text-[#52635b]">
        {market.historyWeeks
          ? `${market.historyWeeks} full ${market.historyWeeks === 1 ? "week" : "weeks"} of history, ${formatWeek(market.historyFrom as string)} to week starting ${formatWeek(market.historyTo as string)}. Amounts are in ${market.currency} only and are never added to other currencies.`
          : `Amounts are in ${market.currency} only and are never added to other currencies.`}
      </p>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {market.metrics.map((series) => (
          <MetricPanel key={series.metric} series={series} id={`${id}-${series.metric}`} />
        ))}
      </div>
    </section>
  );
}

export default function ForecastTrendsView({
  data,
  loading = false,
  error = "",
}: {
  data: ForecastTrendsResponse | null;
  loading?: boolean;
  error?: string;
}) {
  const notConnected = data?.status === "not_connected";
  const markets = data?.markets ?? [];
  return (
    <main className="min-h-screen overflow-x-hidden bg-[#f7f8f6] text-[#202923]">
      <AdminPageHeading
        section="Insights"
        title="Forecast and trends"
        description="Weekly paid orders and sales for each market, and an estimate of the next weeks when there is enough history. Read-only."
      >
        <Link href="/admin/analytics" prefetch={false} className={`${adminAction} ${focusRing}`}>
          Open Sales Analytics
        </Link>
      </AdminPageHeading>

      <div className="mx-auto max-w-[1500px] space-y-5 px-4 py-5 sm:px-7 lg:px-8">
        <section aria-labelledby="forecast-how-to-read" className="rounded-2xl border border-blue-200 bg-blue-50 p-5 text-sm leading-6 text-blue-900">
          <h2 id="forecast-how-to-read" className="font-semibold">How to read this</h2>
          <p className="mt-1 max-w-4xl">
            Each market has two charts: how many paid orders came in each week, and how much those orders were worth. The solid line is what really happened.
            When there are enough full weeks, a dashed line shows an estimate for the next weeks, with a shaded likely range. Every estimate is labelled
            &ldquo;{FORECAST_BADGE}&rdquo;: it is worked out from past weeks only and can be wrong. We also check each estimate against a simple guess
            (&ldquo;next week will be like recent weeks&rdquo;). If the estimate did not beat that simple guess on past weeks, the page says so.
          </p>
          <p className="mt-2 max-w-4xl">
            UK sales (GBP) and Nigeria sales (NGN) are always shown separately and never added together. Nothing on this page saves, sends or changes anything.
          </p>
        </section>

        <p className="sr-only" aria-live="polite">
          {loading ? "Loading forecast…" : ""}
        </p>
        {loading && (
          <p className="rounded-2xl border border-gray-200 bg-white p-6 text-sm text-[#52635b]">Loading order history…</p>
        )}

        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error}
          </p>
        )}

        {notConnected && (
          <section aria-labelledby="forecast-not-connected" className="rounded-2xl border border-dashed border-gray-300 bg-white p-6 text-sm text-[#33413a]">
            <h2 id="forecast-not-connected" className="flex items-center gap-2 text-base font-semibold text-[#172a21]">
              <Unplug aria-hidden="true" className="h-5 w-5" /> Order data is not connected
            </h2>
            <p className="mt-2 max-w-3xl">
              This screen reads the same order records as the Orders page, but the store&rsquo;s order database is not connected in this environment, so
              there is no history to show and no forecast. Nothing has been estimated. The Zayvi developers (Team One) need to connect the order
              backend for this site; after that, history appears here automatically.
            </p>
          </section>
        )}

        {data && data.dataWarnings.length > 0 && (
          <ul className="list-disc rounded-xl border border-amber-300 bg-amber-50 p-4 pl-8 text-sm text-amber-900">
            {data.dataWarnings.map((warning) => (
              <li key={warning}>Data warning: {warning}</li>
            ))}
          </ul>
        )}

        {data && !notConnected && markets.length === 0 && (
          <section aria-labelledby="forecast-empty" className="rounded-2xl border border-dashed border-gray-300 bg-white p-6 text-sm text-[#33413a]">
            <h2 id="forecast-empty" className="text-base font-semibold text-[#172a21]">No orders yet</h2>
            <p className="mt-2 max-w-3xl">
              There are no orders in the store&rsquo;s records yet, so there is no history and no forecast. Charts appear here after the first full
              week with an order. A forecast needs at least {data.minimumWeeks} full weeks of orders in a market.
            </p>
          </section>
        )}

        {markets.map((market) => (
          <MarketSection key={market.currency} market={market} />
        ))}

        {data && !notConnected && (
          <section aria-labelledby="forecast-assumptions" className="rounded-2xl border border-gray-200 bg-white p-4 text-sm text-[#33413a] sm:p-5">
            <h2 id="forecast-assumptions" className="text-base font-semibold text-[#172a21]">Assumptions and sources</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>
                <strong>Assumption:</strong> a &ldquo;paid order&rdquo; is an order whose payment status is paid today. Orders refunded later drop out of the
                week they were placed, the same rule as Sales Analytics.
              </li>
              <li>
                <strong>Assumption:</strong> weeks run Monday to Sunday in UTC. The current week is left out until it ends (last full week starts{" "}
                {formatWeek(data.lastCompleteWeekStart)}).
              </li>
              <li>
                <strong>Assumption:</strong> the likely range assumes the next weeks miss by about as much as past weeks did. Big changes such as a sale,
                a new product or a stock-out are not known to the estimate.
              </li>
              <li>Estimates cover the next {data.horizonWeeks} weeks and need at least {data.minimumWeeks} full weeks of history.</li>
              {data.sources.map((source) => (
                <li key={source}>Source: {source}.</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
