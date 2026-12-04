"use client";

import { useEffect, useState } from "react";

import BillingPlansView from "@/components/admin/BillingPlansView";
import type { AdminBillingOverview } from "@/lib/billing/admin-overview";

/** Read-only plans and billing overview. Nothing here changes a plan or charges anyone. */
export default function AdminBillingPage() {
  const [data, setData] = useState<AdminBillingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/billing/plans", { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          window.location.href = "/admin";
          return;
        }
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error || "Unable to load plans and billing.");
        if (!cancelled) setData(payload as AdminBillingOverview);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load plans and billing.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <BillingPlansView data={data} loading={loading} error={error} />;
}
