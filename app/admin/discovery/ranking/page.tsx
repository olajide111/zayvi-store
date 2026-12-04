"use client";

import { useEffect, useState } from "react";

import DiscoveryRankingView, { type RankingMarketFilter } from "@/components/admin/DiscoveryRankingView";
import type { AdminRankingResponse } from "@/lib/discovery/admin-ranking";

/** Read-only ranked view of discovery candidates. Approval stays on /admin/discovery. */
export default function DiscoveryRankingPage() {
  const [market, setMarket] = useState<RankingMarketFilter>("all");
  const [data, setData] = useState<AdminRankingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const query = market === "all" ? "" : "?market=" + encodeURIComponent(market);

    fetch("/api/admin/discovery/ranking" + query, { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          window.location.href = "/admin";
          return;
        }
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error || "Unable to load the discovery ranking.");
        if (!cancelled) {
          setData(payload as AdminRankingResponse);
          setError("");
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load the discovery ranking.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [market]);

  return (
    <DiscoveryRankingView
      data={data}
      market={market}
      loading={loading}
      error={error}
      onMarketChange={(next) => {
        setLoading(true);
        setMarket(next);
      }}
    />
  );
}
