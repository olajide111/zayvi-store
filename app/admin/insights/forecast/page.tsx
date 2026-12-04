"use client";

import { useEffect, useState } from "react";

import ForecastTrendsView from "@/components/admin/ForecastTrendsView";
import type { ForecastTrendsResponse } from "@/lib/insights/forecast-trends";

/** Read-only weekly history and forecast. Nothing on this page saves or changes data. */
export default function ForecastTrendsPage() {
  const [data, setData] = useState<ForecastTrendsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/insights/forecast", { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          window.location.href = "/admin";
          return;
        }
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error || "Unable to load the forecast.");
        if (!cancelled) {
          setData(payload as ForecastTrendsResponse);
          setError("");
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load the forecast.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <ForecastTrendsView data={data} loading={loading} error={error} />;
}
