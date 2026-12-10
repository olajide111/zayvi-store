"use client";

import CheckoutResultShell from "@/components/CheckoutResultShell";
import ClearBasketOnPaid from "@/components/ClearBasketOnPaid";
import PreviewKredalButton from "@/components/PreviewKredalButton";
import { useEffect, useState } from "react";
import { guestPaymentPollDelay, readGuestPaymentStatus } from "@/lib/preview-guest-payment-status";

export default function BuyerTestCheckout({ orderNumber, returned, expiryReported }: { orderNumber: string; returned: boolean; expiryReported: boolean }) {
  const [status, setStatus] = useState<ReturnType<typeof readGuestPaymentStatus>>(null);
  const [checking, setChecking] = useState(Boolean(orderNumber));
  const [waiting, setWaiting] = useState(false);
  const [pollEnded, setPollEnded] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!orderNumber) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let checks = 0;

    function schedule(retryable: boolean) {
      const delay = guestPaymentPollDelay(returned, checks, retryable);
      setWaiting(delay !== null);
      setPollEnded(returned && retryable && delay === null);
      if (delay !== null) timer = setTimeout(check, delay);
    }

    async function check() {
      checks += 1;
      setChecking(true);
      try {
        const response = await fetch("/api/storefront/checkout/status", {
          signal: controller.signal, cache: "no-store",
        });
        if (controller.signal.aborted) return;
        if (response.status === 503 || response.status === 429) {
          setError("The order status is temporarily unavailable.");
          schedule(true);
          return;
        }
        const data = response.ok ? readGuestPaymentStatus(await response.json(), orderNumber) : null;
        if (controller.signal.aborted) return;
        setStatus(data);
        setError(data ? "" : "Open this order in the browser where you saved it.");
        schedule(data?.awaitingPayment === true);
      } catch {
        if (!controller.signal.aborted) {
          setError("The order status is temporarily unavailable.");
          schedule(true);
        }
      } finally {
        if (!controller.signal.aborted) setChecking(false);
      }
    }

    void check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [orderNumber, returned, revision]);

  const paid = status?.status === "paid";
  return (
    <CheckoutResultShell market="NG" heading="Nigeria test checkout" paid={paid}>
      <ClearBasketOnPaid market="NG" paid={paid} />
      <p>No real money moves and nothing will be shipped.</p>
      {orderNumber && <p className="break-words font-semibold text-[#111]">Order {orderNumber}</p>}
      <p className="font-semibold text-[#111]" role="status">
        {status ? status.label : !orderNumber ? "Open checkout from a saved basket." : error ? "" : "Checking order…"}
      </p>
      {waiting && <p>Zayvi will check again shortly.</p>}
      {pollEnded && <p>Confirmation is taking longer than expected. Check this order again before starting another payment.</p>}
      {error && <p className="text-red-800" role="alert">{error}</p>}
      <div className="flex flex-wrap gap-3 pt-2">
        {status?.canOpenCheckout && !error && <PreviewKredalButton orderNumber={orderNumber} resume={status.status === "pending"} retry={status.status === "failed" || (expiryReported && status.status === "pending")} />}
        {orderNumber && !paid && <button type="button" disabled={checking} onClick={() => setRevision(current => current + 1)}
          className="min-h-11 rounded-lg border border-[#215241] px-4 text-sm font-semibold text-[#215241]">
          Check payment status
        </button>}
      </div>
    </CheckoutResultShell>
  );
}
