"use client";

import { useEffect, useState } from "react";
import type { RecoveredPreviewReceipt } from "@/lib/delivery";

export function usePreviewReceipt(marketCode: "GB" | "NG", enabled = true) {
  const [revision, setRevision] = useState(0);
  const [recovery, setRecovery] = useState<{
    market: "GB" | "NG"; revision: number; receipt: RecoveredPreviewReceipt | null; failed?: boolean;
  } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 15_000);

    async function recoverReceipt() {
      try {
        const response = await fetch(`/api/storefront/checkout/status?market=${marketCode}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok && response.status !== 404) throw new Error("Preview order lookup failed");
        const receipt = response.ok ? (await response.json()).receipt ?? null : null;
        if (active) setRecovery({ market: marketCode, revision, receipt });
      } catch {
        if (active) setRecovery({ market: marketCode, revision, receipt: null, failed: true });
      } finally {
        clearTimeout(timer);
      }
    }

    void recoverReceipt();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, marketCode, revision]);

  const result = recovery?.market === marketCode && recovery.revision === revision ? recovery : null;
  return { result, retry: () => setRevision(current => current + 1) };
}
