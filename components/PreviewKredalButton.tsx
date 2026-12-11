"use client";

import { useEffect, useRef, useState } from "react";

export default function PreviewKredalButton({ orderNumber, provider = "kredal", resume = false, retry = false }: { orderNumber: string; provider?: "kredal" | "square"; resume?: boolean; retry?: boolean }) {
  const opening = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState("");
  const market = provider === "square" ? "GB" : "NG";

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/storefront/checkout/connection?market=" + market, { cache: "no-store", signal: controller.signal })
      .then(response => response.json())
      .then(data => {
        if (data?.available === false) {
          setUnavailable(typeof data.message === "string" ? data.message : "Payment is not available for this store right now. Nothing has been charged.");
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [market]);

  async function openCheckout() {
    if (opening.current) return;
    opening.current = true;
    setBusy(true);
    setError("");

    try {
      const response = await fetch(provider === "square" ? "/api/storefront/checkout/square" : "/api/storefront/checkout/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber }),
      });
      const data = await response.json();

      if (response.ok && typeof data.checkoutUrl === "string") {
        window.location.assign(data.checkoutUrl);
        return;
      }

      if (data.code === "payment_unavailable") setUnavailable(String(data.error));
      setError(typeof data.error === "string" ? data.error : "Could not open test checkout. Try again.");
    } catch {
      setError("Could not open test checkout. Try again.");
    }

    opening.current = false;
    setBusy(false);
  }

  return (
    <div>
      <button
        type="button"
        disabled={busy || Boolean(unavailable)}
        onClick={openCheckout}
        className="min-h-11 rounded-lg bg-[#215241] px-4 text-sm font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Opening checkout…" : provider === "square" ? "Pay by card with Square (test)" : retry ? "Retry Kredal test checkout" : resume ? "Resume Kredal test checkout" : "Continue to Kredal (guest test checkout)"}
      </button>
      {provider === "kredal" && <p className="mt-2 text-sm text-[#52635b]">Payment methods are shown on Kredal’s checkout page. No Zayvi account is required.</p>}
      {unavailable && <p className="mt-2 text-sm text-red-800" role="alert">{unavailable}</p>}
      {error && <p className="mt-2 text-sm text-red-800" role="alert">{error}</p>}
    </div>
  );
}
