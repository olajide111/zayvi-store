"use client";

import { useRef, useState } from "react";

export default function PreviewKredalButton({ orderNumber }: { orderNumber: string }) {
  const opening = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function openCheckout() {
    if (opening.current) return;
    opening.current = true;
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/storefront/checkout/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber }),
      });
      const data = await response.json();

      if (response.ok && typeof data.checkoutUrl === "string") {
        window.location.assign(data.checkoutUrl);
        return;
      }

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
        disabled={busy}
        onClick={openCheckout}
        className="min-h-11 rounded-lg bg-[#215241] px-4 text-sm font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Opening Kredal…" : "Open Kredal test checkout"}
      </button>
      {error && <p className="mt-2 text-sm text-red-800" role="alert">{error}</p>}
    </div>
  );
}
