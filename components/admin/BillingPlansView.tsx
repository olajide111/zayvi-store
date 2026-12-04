import { AlertTriangle, Info } from "lucide-react";

import AdminPageHeading from "@/components/admin/AdminPageHeading";
import type { AdminBillingOverview, AdminPlan } from "@/lib/billing/admin-overview";

const MARKET_NAMES: Record<string, string> = { GB: "United Kingdom", NG: "Nigeria" };

const yesNo = (value: boolean) => (value ? "Yes" : "No");
const productLimit = (plan: AdminPlan) => (plan.maxProducts === null ? "No plan limit" : `Up to ${plan.maxProducts}`);
const marketsText = (plan: AdminPlan) =>
  `${plan.markets.map((m) => MARKET_NAMES[m] ?? m).join(" and ")} (${plan.maxEnabledMarkets} switched on at once)`;
const publishingText = (plan: AdminPlan) =>
  plan.premiumThemes ? "Standard and premium themes can be published" : "Standard (free) themes only";

type Row = { label: string; explain?: string; value: (plan: AdminPlan) => string };
const ROWS: Row[] = [
  { label: "Premium themes", explain: "Extra paid store designs.", value: (p) => yesNo(p.premiumThemes) },
  { label: "Markets", explain: "The countries a seller may sell into.", value: marketsText },
  { label: "Products", explain: "How many products a store may list.", value: productLimit },
  { label: "Publishing", explain: "Which designs a seller may put live.", value: publishingText },
  { label: "Custom domain", explain: "Using the seller's own web address.", value: (p) => yesNo(p.customDomain) },
  { label: "Team seats", explain: "People who may sign in to manage the store.", value: (p) => String(p.teamSeats) },
  { label: "Free trial", value: (p) => (p.trialDays > 0 ? `${p.trialDays} days` : "None") },
];

export default function BillingPlansView({
  data,
  loading = false,
  error = "",
}: {
  data: AdminBillingOverview | null;
  loading?: boolean;
  error?: string;
}) {
  return (
    <main className="min-h-screen bg-[#f7f8f6] text-[#202923]">
      <AdminPageHeading
        section="Insights"
        title="Plans and billing"
        description="What each seller plan includes, and how far plan checking is switched on. Read-only."
      />

      <div className="mx-auto max-w-[1500px] space-y-5 px-4 py-5 sm:px-7 lg:px-8">
        <section aria-labelledby="billing-how-to-read" className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
          <h2 id="billing-how-to-read" className="flex items-center gap-2 text-sm font-semibold text-blue-900">
            <Info aria-hidden="true" className="h-4 w-4" /> How to read this
          </h2>
          <p className="mt-1 max-w-4xl text-sm leading-6 text-blue-900">
            A plan is a package a seller could pay for. This page lists the plans as the website currently defines them,
            and shows whether the website is checking plans yet. Nothing here charges anyone, saves anything or changes a
            plan. Items marked Assumption are placeholders that you have not approved.
          </p>
        </section>

        {loading && <p className="text-sm text-[#52635b]" aria-live="polite">Loading plans…</p>}

        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error}
          </p>
        )}

        {!loading && !data && !error && (
          <p className="rounded-xl border border-dashed border-gray-300 p-6 text-sm text-[#52635b]">
            No plan data was returned. Team One must supply a plan catalogue before this page can show plans.
          </p>
        )}

        {data && (
          <>
            <section aria-labelledby="billing-mode" className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
              <h2 id="billing-mode" className="text-base font-semibold">Plan checking right now</h2>
              <p className="mt-2 text-sm">
                Current mode: <strong>{data.mode}</strong>
              </p>
              <p className="mt-1 max-w-4xl text-sm leading-6 text-[#33413a]">{data.modeExplanation}</p>
              <p className="mt-3 text-xs text-[#52635b]">
                The mode is read from the server setting ZAYVI_BILLING_ENFORCEMENT. It is changed in hosting by Team One,
                never on this page. Anything other than shadow or enforce counts as off.
              </p>
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[#33413a]">
                <li><strong>Off</strong>: no plan checks run.</li>
                <li><strong>Shadow</strong>: checks run and are logged, nobody is blocked.</li>
                <li><strong>Enforce</strong>: sellers outside their plan are blocked (only once a subscription store exists).</li>
              </ul>
            </section>

            <section aria-labelledby="billing-plans" className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
              <h2 id="billing-plans" className="text-base font-semibold">The plans</h2>
              <p className="mt-1 text-xs text-[#52635b]">Plan list version: {data.catalogueVersion}. Sellers who lose a paid plan move to: {data.fallbackPlanId}.</p>
              <div className="mt-4 grid gap-4 md:grid-cols-3">
                {data.plans.map((plan) => (
                  <article key={plan.id} aria-labelledby={`plan-${plan.id}`} className="rounded-xl border border-gray-200 bg-[#fafbf9] p-4">
                    <h3 id={`plan-${plan.id}`} className="text-base font-semibold">{plan.name}</h3>
                    <p className="mt-1 text-sm text-[#33413a]">{plan.summary}</p>
                    {!plan.offered && <p className="mt-1 text-xs font-semibold">Legacy: not offered to new sellers.</p>}
                    <ul className="mt-3 space-y-1 text-sm">
                      {plan.prices.map((price) => (
                        <li key={price.market}>
                          {MARKET_NAMES[price.market] ?? price.market}: {price.display}
                          {price.assumption && <span className="ml-1 font-semibold text-[#7a4a00]">Assumption</span>}
                        </li>
                      ))}
                    </ul>
                    {plan.limitsAreAssumptions && (
                      <p className="mt-2 text-xs text-[#7a4a00]"><strong>Assumption</strong>: these limits are placeholders, not approved.</p>
                    )}
                  </article>
                ))}
              </div>
            </section>

            <section aria-labelledby="billing-compare" className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
              <h2 id="billing-compare" className="text-base font-semibold">What each plan allows</h2>
              <div className="mt-3 overflow-x-auto">
                <table className="block w-full border-collapse text-left text-sm sm:table sm:min-w-[640px]">
                  <caption className="sr-only">Comparison of what each seller plan allows</caption>
                  <thead className="sr-only sm:not-sr-only">
                    <tr className="border-b border-gray-200 text-xs text-[#52635b]">
                      <th scope="col" className="py-2 pr-3">Feature</th>
                      {data.plans.map((plan) => (
                        <th key={plan.id} scope="col" className="py-2 pr-3">{plan.name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="block sm:table-row-group">
                    {ROWS.map((row) => (
                      <tr key={row.label} className="mb-3 block rounded-lg border border-gray-200 p-3 sm:mb-0 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:border-gray-100 sm:p-0 align-top">
                        <th scope="row" className="block pb-2 font-medium sm:table-cell sm:py-2 sm:pr-3">
                          {row.label}
                          {row.explain && <span className="block text-xs font-normal text-[#52635b]">{row.explain}</span>}
                        </th>
                        {data.plans.map((plan) => (
                          <td key={plan.id} data-label={plan.name} className="flex justify-between gap-4 py-1 text-right before:text-left before:font-medium before:text-[#52635b] before:content-[attr(data-label)] sm:table-cell sm:py-2 sm:text-left sm:before:hidden sm:pr-3">{row.value(plan)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.plans.some((p) => p.limitsAreAssumptions) && (
                <p className="mt-3 text-xs text-[#7a4a00]">
                  <strong>Assumption</strong>: product, market, seat, domain and trial limits above are placeholders awaiting your decision.
                </p>
              )}
              {data.policyIsAssumption && (
                <p className="mt-1 text-xs text-[#7a4a00]">
                  <strong>Assumption</strong>: the grace periods for failed payments (days before access is restricted, and before a store changes) are also placeholders.
                </p>
              )}
            </section>

            <section aria-labelledby="billing-missing" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:p-5">
              <h2 id="billing-missing" className="flex items-center gap-2 text-base font-semibold text-amber-900">
                <AlertTriangle aria-hidden="true" className="h-4 w-4" /> Not connected yet
              </h2>
              <p className="mt-1 text-sm text-amber-900">
                No subscriber counts or revenue are shown because none exist yet. These are the missing pieces.
              </p>
              <ul className="mt-3 space-y-3 text-sm text-amber-900">
                {data.notConnected.map((item) => (
                  <li key={item.id}>
                    <strong>Not connected: {item.title}.</strong> {item.detail}
                    <span className="block text-xs">Who must supply it: {item.owner}</span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
