"use client";

import { useEffect, useState } from "react";

import StorefrontInterestView from "@/components/admin/StorefrontInterestView";
import type { StorefrontInterestOverview } from "@/lib/storefront-interest-admin";

/** Read-only list of "tell me when it opens" sign-ups. */
export default function AdminStorefrontInterestPage() {
  const [data, setData] = useState<StorefrontInterestOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/storefront-interest", { credentials: "include", cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          window.location.href = "/admin";
          return;
        }
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error || "Unable to load sign-ups.");
        if (!cancelled) setData(payload as StorefrontInterestOverview);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load sign-ups.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return <StorefrontInterestView data={data} loading={loading} error={error} />;
}
