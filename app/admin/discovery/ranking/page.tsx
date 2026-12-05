"use client";

import { useEffect, useState } from "react";

import CostSettingsPanel from "@/components/admin/CostSettingsPanel";
import DiscoveryRankingView, { type RankingMarketFilter, type RankingSort } from "@/components/admin/DiscoveryRankingView";
import SearchInterestPanel from "@/components/admin/SearchInterestPanel";
import type { SearchInterest } from "@/lib/discovery/search-interest";
import { loadSavedInterest } from "@/lib/discovery/search-interest-storage";
import type { CostSettings } from "@/lib/discovery/cost-settings";
import { loadSavedCostSettings } from "@/lib/discovery/cost-settings-storage";
import type { AdminRankingResponse } from "@/lib/discovery/admin-ranking";

/** Read-only ranked view of discovery candidates. Approval stays on /admin/discovery. */
export default function DiscoveryRankingPage() {
  const [market, setMarket] = useState<RankingMarketFilter>("all");
  const [data, setData] = useState<AdminRankingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sort, setSort] = useState<RankingSort>("rank");
  const [settings, setSettings] = useState<CostSettings | null>(null);
  const [interest, setInterest] = useState<SearchInterest[]>([]);

  // Saved settings live in this browser; read them once before the first ranking request.
  useEffect(() => {
    setSettings(loadSavedCostSettings());
    setInterest(loadSavedInterest());
  }, []);

  useEffect(() => {
    if (settings === null) return;
    let cancelled = false;
    const query = market === "all" ? "" : "?market=" + encodeURIComponent(market);

    const params = new URLSearchParams(query.replace(/^\?/, ""));
    if (Object.keys(settings).length) params.set("costSettings", JSON.stringify(settings));
    const search = params.toString();

    fetch("/api/admin/discovery/ranking" + (search ? "?" + search : ""), { credentials: "include", cache: "no-store" })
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
  }, [market, settings]);

  return (
    <DiscoveryRankingView
      data={data}
      market={market}
      loading={loading}
      error={error}
      sort={sort}
      onSortChange={setSort}
      searchInterest={interest}
      settingsPanel={
        <>
          {settings ? <CostSettingsPanel saved={settings} onSave={(next) => { setLoading(true); setSettings(next); }} /> : null}
          <SearchInterestPanel saved={interest} onChange={setInterest} />
        </>
      }
      onMarketChange={(next) => {
        setLoading(true);
        setMarket(next);
      }}
    />
  );
}
