"use client";

import Link from "next/link";
import AdminPageHeading, { adminAction } from "@/components/admin/AdminPageHeading";

import { useEffect, useState } from "react";

type MigrationReadiness = {
  name: string;
  feature: string;
  description: string;
  applied: boolean;
  appliedAt?: string | null;
};

type ReadinessResponse = {
  source: string;
  generatedAt: string;
  readinessSource: "schema_markers";
  allReady: boolean;
  appliedCount: number;
  pendingCount: number;
  latestAppliedMigration?: string | null;
  requiredMigrations: MigrationReadiness[];
};

const supplierAndPilotMigrations = [
  "0036_cj_discovery_costs.sql",
  "0037_cj_allocation_tracking.sql",
  "0038_printful_allocation_orders.sql",
  "0039_hammy_store_provisioning.sql",
];

export default function SystemReadinessPage() {
  const [data, setData] = useState<ReadinessResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pendingOnly, setPendingOnly] = useState(false);

  useEffect(() => {
    fetch("/api/admin/system-readiness", {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (response) => {
        if (response.status === 401) {
          window.location.href = "/admin";
          return null;
        }

        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload?.error || "Unable to load system readiness.");
        }

        return payload;
      })
      .then((payload) => payload && setData(payload))
      .catch((err) =>
        setError(
          err instanceof Error ? err.message : "Unable to load system readiness."
        )
      )
      .finally(() => setLoading(false));
  }, []);

  const reportedChecks = new Set(data?.requiredMigrations.map((migration) => migration.name));
  const unreportedChecks = supplierAndPilotMigrations.filter((name) => !reportedChecks.has(name));
  const allChecksPassed = Boolean(data?.allReady && unreportedChecks.length === 0);

  return (
    <main className="min-h-screen bg-[#f7f8f6] text-[#202923]">
      <AdminPageHeading section="Store" title="System readiness" description="Check which Preview operations are backed by the current database schema.">
        <Link href="/admin/settings" prefetch={false} className={adminAction}>Settings</Link>
      </AdminPageHeading>

      <section className="mx-auto max-w-[1300px] px-4 py-5 sm:px-7 lg:px-8">
        {loading && (
          <div className="py-16 text-center text-sm text-gray-400">
            Checking schema readiness...
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {!loading && !error && data && (
          <>
            <div
              className={
                "rounded-2xl border p-5 " +
                (allChecksPassed
                  ? "border-emerald-100 bg-emerald-50"
                  : "border-amber-100 bg-amber-50")
              }
            >
              <div
                className={
                  "text-sm font-semibold " +
                  (allChecksPassed ? "text-emerald-800" : "text-amber-800")
                }
              >
                {allChecksPassed
                  ? "All reported schema checks passed"
                  : data.pendingCount > 0
                    ? "Preview has pending schema checks"
                    : "Preview schema coverage is incomplete"}
              </div>
              <p
                className={
                  "mt-1 max-w-4xl text-xs leading-5 " +
                  (allChecksPassed ? "text-emerald-700" : "text-amber-700")
                }
              >
                These checks use PostgreSQL schema markers and database permissions. Use the pending
                and unreported checks to identify what still needs verification before enabling a feature.
              </p>
            </div>

            {unreportedChecks.length > 0 && (
              <div className="mt-4 rounded-2xl border border-amber-100 bg-amber-50 p-5 text-amber-800">
                <h2 className="text-sm font-semibold">Checks missing from the deployed backend response</h2>
                <ul className="mt-2 space-y-1 break-all font-mono text-xs">
                  {unreportedChecks.map((name) => <li key={name}>{name}</li>)}
                </ul>
                <p className="mt-2 text-xs leading-5">
                  Verify these features against the deployed backend before using the readiness result.
                </p>
              </div>
            )}

            <div className="mt-6 grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-gray-200 bg-white p-5">
                <div className="text-xs text-[#52635b]">Applied</div>
                <div className="mt-1.5 text-2xl font-semibold tabular-nums">{data.appliedCount}</div>
              </div>
              <div className="rounded-2xl border border-gray-200 bg-white p-5">
                <div className="text-xs text-[#52635b]">Pending</div>
                <div className="mt-1.5 text-2xl font-semibold tabular-nums">{data.pendingCount}</div>
              </div>
              <div className="rounded-2xl border border-gray-200 bg-white p-5">
                <div className="text-xs text-[#52635b]">Latest applied</div>
                <div className="mt-2 break-all text-sm font-semibold">
                  {data.latestAppliedMigration || "None recorded"}
                </div>
              </div>
            </div>

            <div className="mt-6 overflow-hidden rounded-2xl border border-gray-200 bg-white">
              <div className="border-b border-gray-100 px-5 py-4">
                <h2 className="text-sm font-semibold">Feature migration readiness</h2>
                <p className="mt-1 text-xs text-[#52635b]">
                  The deployed backend reports each migration it checks. The list includes payment, storefront and supplier dependencies.
                </p>
              </div>

              <label className="flex items-center gap-2 border-b border-[#dfe6e1] px-5 py-3 text-sm text-[#52635b]">
                <input type="checkbox" checked={pendingOnly} onChange={(event) => setPendingOnly(event.target.checked)} />
                Pending only
              </label>
              {pendingOnly && data.requiredMigrations.every((migration) => migration.applied) && (
                <p className="px-5 py-4 text-sm text-[#52635b]">All reported migration checks passed.</p>
              )}
              <div className="divide-y divide-gray-100">
                {data.requiredMigrations.filter((migration) => !pendingOnly || !migration.applied).map((migration) => (
                  <div
                    key={migration.name}
                    className="grid gap-3 px-5 py-4 xl:grid-cols-[minmax(165px,0.9fr)_minmax(0,1.5fr)_120px]"
                  >
                    <div>
                      <div className="text-sm font-semibold">{migration.feature}</div>
                      <div className="mt-1 font-mono text-[11px] text-gray-400">
                        {migration.name}
                      </div>
                    </div>

                    <div className="text-xs leading-5 text-gray-500">
                      {migration.description}
                    </div>

                    <div className="xl:text-right">
                      <span
                        className={
                          "inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold " +
                          (migration.applied
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-700")
                        }
                      >
                        {migration.applied ? "Applied" : "Pending"}
                      </span>
                      {migration.appliedAt && (
                        <div className="mt-1 text-[10px] text-gray-400">
                          {new Date(migration.appliedAt).toLocaleString("en-GB")}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-6 rounded-2xl border border-gray-200 bg-white p-5">
              <h2 className="text-sm font-semibold">Activation rule</h2>
              <p className="mt-2 text-xs leading-5 text-gray-500">
                Use the Preview database migration runbook and the existing authenticated
                Terraform/bootstrap path. Do not enable live payment, automatic fulfilment,
                supplier submission or automatic reordering merely because application code
                has been merged.
              </p>
              <a
                href="https://github.com/olajide111/zayvi-store/blob/zayvi-admin-dashboard/docs/runbooks/preview-database-migrations.md"
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-block text-xs font-semibold text-[#31543b] hover:underline"
              >
                Open Preview migration runbook →
              </a>
            </div>

            <div className="mt-4 text-right text-[11px] text-gray-400">
              Generated {new Date(data.generatedAt).toLocaleString("en-GB")}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
