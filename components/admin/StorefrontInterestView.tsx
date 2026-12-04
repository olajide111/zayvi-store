import { Download, Info } from "lucide-react";

import AdminPageHeading from "@/components/admin/AdminPageHeading";
import type { StorefrontInterestOverview } from "@/lib/storefront-interest-admin";

const MARKET_NAMES: Record<string, string> = { GB: "United Kingdom", NG: "Nigeria" };
const marketName = (code: string) => MARKET_NAMES[code] ?? code;

function when(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

export default function StorefrontInterestView({
  data,
  loading = false,
  error = "",
}: {
  data: StorefrontInterestOverview | null;
  loading?: boolean;
  error?: string;
}) {
  return (
    <main className="min-h-screen bg-[#f7f8f6] text-[#202923]">
      <AdminPageHeading
        section="Insights"
        title="Opening-day sign-ups"
        description="People who left their email on the Preview store to be told when ordering opens. Read-only."
      />

      <div className="mx-auto max-w-[1500px] space-y-5 px-4 py-5 sm:px-7 lg:px-8">
        <section aria-labelledby="interest-how" className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
          <h2 id="interest-how" className="flex items-center gap-2 text-sm font-semibold text-blue-900">
            <Info aria-hidden="true" className="h-4 w-4" /> How to read this
          </h2>
          <p className="mt-1 max-w-4xl text-sm leading-6 text-blue-900">
            Each person ticked a box agreeing to be emailed once when ordering opens. These are personal email
            addresses: keep the file private, use it only for that one message, and remove anyone who asks. Nothing is
            emailed from this page.
          </p>
        </section>

        {loading && <p className="text-sm text-[#52635b]" aria-live="polite">Loading sign-ups…</p>}

        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>
        )}

        {!loading && !data && !error && (
          <p className="rounded-xl border border-dashed border-gray-300 p-6 text-sm text-[#52635b]">
            No sign-up data was returned. The sign-up storage may not be set up yet (Team One applies migration 0034
            and deploys the Preview Lambda).
          </p>
        )}

        {data && (
          <>
            <section aria-labelledby="interest-totals">
              <h2 id="interest-totals" className="text-lg font-semibold">Totals</h2>
              {data.totals.length === 0 ? (
                <p className="mt-2 rounded-xl border border-dashed border-gray-300 p-6 text-sm text-[#52635b]">
                  No one has signed up yet.
                </p>
              ) : (
                <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {data.totals.map((row) => (
                    <li key={row.market} className="rounded-xl border border-[#dfe6e1] bg-white p-4">
                      <p className="text-sm text-[#52635b]">{marketName(row.market)}</p>
                      <p className="text-3xl font-semibold">{row.total}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {data.latest.length > 0 && (
              <section aria-labelledby="interest-latest">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="interest-latest" className="text-lg font-semibold">Latest {data.latest.length}</h2>
                  <a
                    href="/api/admin/storefront-interest?format=csv"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#9eafa3] bg-white px-4 text-sm font-semibold text-[#215241]"
                  >
                    <Download aria-hidden="true" className="h-4 w-4" /> Download as spreadsheet (CSV)
                  </a>
                </div>
                <table className="mt-3 block w-full text-left text-sm sm:table">
                  <caption className="sr-only">Latest sign-ups, newest first</caption>
                  <thead className="sr-only sm:not-sr-only">
                    <tr className="border-b border-[#dfe6e1] text-[#52635b]">
                      <th scope="col" className="py-2 pr-4 font-medium">Email</th>
                      <th scope="col" className="py-2 pr-4 font-medium">Market</th>
                      <th scope="col" className="py-2 font-medium">Signed up</th>
                    </tr>
                  </thead>
                  <tbody className="block sm:table-row-group">
                    {data.latest.map((row) => (
                      <tr
                        key={row.market + row.email}
                        className="mb-3 block rounded-lg border border-[#dfe6e1] bg-white p-3 sm:mb-0 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:bg-transparent sm:p-0"
                      >
                        <td data-label="Email" className="block break-all py-1 sm:table-cell sm:py-2 sm:pr-4">{row.email}</td>
                        <td data-label="Market" className="block py-1 sm:table-cell sm:py-2 sm:pr-4"><span className="mr-2 text-xs font-medium text-[#52635b] sm:hidden">Market</span>{marketName(row.market)}</td>
                        <td data-label="Signed up" className="block py-1 sm:table-cell sm:py-2"><span className="mr-2 text-xs font-medium text-[#52635b] sm:hidden">Signed up</span>{when(row.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
