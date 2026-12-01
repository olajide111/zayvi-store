"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const statusText: Record<string, string> = {
  unpaid: "Awaiting test payment",
  pending: "Awaiting confirmation from Kredal",
  paid: "Test payment verified",
  failed: "Test payment was unsuccessful",
  partially_refunded: "Test payment partially refunded",
  refunded: "Test payment refunded",
};

export default function BuyerTestCheckout({ orderNumber, returned }: { orderNumber: string; returned: boolean }) {
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!orderNumber) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let checks = 0;

    async function check() {
      try {
        const response = await fetch("/api/storefront/checkout/status", { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok || data.orderNumber !== orderNumber || typeof data.paymentStatus !== "string") {
          setStatus(null);
          setError(response.status === 503 ? "Could not check this order. Try again." : "Open this order in the browser where you saved it.");
          return;
        }

        setStatus(data.paymentStatus);
        setError("");
        if (returned && ["unpaid", "pending"].includes(data.paymentStatus) && ++checks < 8) {
          timer = setTimeout(check, 3000);
        }
      } catch {
        if (!controller.signal.aborted) setError("Could not check this order. Try again.");
      }
    }

    void check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [orderNumber, returned, revision]);

  async function openCheckout() {
    if (starting) return;
    setStarting(true);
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
      setError(typeof data.error === "string" ? data.error : "Could not open test checkout.");
    } catch {
      setError("Could not open test checkout. Try again.");
    }
    setStarting(false);
  }

  return (
    <main className="mx-auto max-w-xl px-6 py-12">
      <Link href="/?market=NG" className="text-sm font-medium underline">Continue shopping</Link>
      <h1 className="mt-6 text-3xl font-semibold">Nigeria test checkout</h1>
      <p className="mt-2 text-sm">No real money moves and nothing will be shipped.</p>
      {orderNumber && <p className="mt-5 break-words text-sm">{orderNumber}</p>}
      <p className="mt-2 font-semibold" role="status">
        {status ? statusText[status] ?? "Checking payment status" : !orderNumber ? "Open checkout from a saved basket." : error ? "" : "Checking order…"}
      </p>
      {error && <p className="mt-3 text-sm text-red-800" role="alert">{error}</p>}
      <div className="mt-5 flex flex-wrap gap-3">
        {(status === "unpaid" || status === "pending") && (
          <button type="button" disabled={starting} onClick={openCheckout}
            className="min-h-11 rounded-lg bg-[#215241] px-4 text-sm font-semibold text-white disabled:opacity-50">
            {starting ? "Opening Kredal…" : "Open Kredal test checkout"}
          </button>
        )}
        {orderNumber && <button type="button" onClick={() => setRevision(current => current + 1)}
          className="min-h-11 rounded-lg border border-[#215241] px-4 text-sm font-semibold text-[#215241]">
          Check payment status
        </button>}
      </div>
    </main>
  );
}
