"use client";

import { guidanceForState } from "@/lib/printful/status-policy";
import { useState } from "react";

export type PrintfulAllocationView = {
  orderId: number | null;
  state: string | null;
  checkedAt: string | null;
  lastError: string | null;
  shipments: { shipmentId: number; carrier: string | null; trackingNumber: string | null; trackingUrl: string | null; status: string | null; shippedAt: string | null }[];
};

const stateLabels: Record<string, string> = {
  reserved: "Ready to create", submitting: "Creating draft", draft: "Draft at Printful (not confirmed, not charged)", pending: "Confirmed, waiting to start",
  inprocess: "In production", partial: "Partly shipped", fulfilled: "Shipped", failed: "Rejected by Printful", canceled: "Cancelled at Printful", onhold: "On hold at Printful",
};

/**
 * Staff panel for one Printful supplier allocation on a PAID order. Create draft and Refresh only.
 * Confirming and paying Printful is a separate staff approval and is deliberately not offered here.
 */
export default function PrintfulAllocationPanel({ orderId, allocationId, paid, printful, onChanged }: {
  orderId: string; allocationId: string; paid: boolean; printful: PrintfulAllocationView; onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function run(action: "create" | "refresh") {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/orders/${orderId}/fulfilment-plan/allocations/${allocationId}/printful`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }),
      });
      const data = await response.json().catch(() => null);
      setMessage(response.ok
        ? (action === "create" ? "Printful draft saved. Nothing has been confirmed or charged." : "Updated from Printful.")
        : typeof data?.error === "string" ? data.error : "Could not complete that action. Nothing was charged.");
      onChanged();
    } catch {
      setMessage("Could not reach Zayvi. Nothing was charged.");
    }
    setBusy(false);
  }

  const label = printful.state ? stateLabels[printful.state] ?? printful.state : "Not created yet";
  return (
    <section className="mt-3 rounded-lg border border-[#dfe6e1] bg-white p-3 text-xs" aria-label="Printful order">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-semibold">Printful</div>
          <div className="mt-1 text-[#52635b]">{label}{printful.orderId ? ` · Printful order ${printful.orderId}` : ""}</div>
          <div className="mt-1 text-gray-500">{printful.checkedAt ? `Last checked ${new Date(printful.checkedAt).toLocaleString("en-GB")}` : "Not checked yet"}</div>
        </div>
        <div className="flex gap-2">
          {printful.orderId === null && (
            <button type="button" disabled={busy || !paid} onClick={() => void run("create")}
              className="min-h-11 rounded-lg bg-[#215241] px-3 font-semibold text-white disabled:opacity-50">
              {busy ? "Working…" : "Create Printful draft"}
            </button>
          )}
          {printful.orderId !== null && (
            <button type="button" disabled={busy} onClick={() => void run("refresh")}
              className="min-h-11 rounded-lg border border-[#215241] px-3 font-semibold text-[#215241] disabled:opacity-50">
              {busy ? "Refreshing…" : "Refresh from Printful"}
            </button>
          )}
        </div>
      </div>
      {!paid && printful.orderId === null && <p className="mt-2 text-gray-500">A draft can only be created once Zayvi has confirmed payment.</p>}
      {printful.orderId !== null && (() => { const g = guidanceForState(printful.state); return (
        <p role={g.category === "needs_staff" ? "alert" : undefined} className={"mt-2 " + (g.category === "needs_staff" ? "font-semibold text-amber-900" : "text-[#52635b]")}>{g.message}</p>
      ); })()}
      {printful.lastError && <p role="alert" className="mt-2 text-red-800">{printful.lastError}</p>}
      {printful.shipments.length > 0 && (
        <ul className="mt-2 space-y-1" aria-label="Shipments">
          {printful.shipments.map(item => (
            <li key={item.shipmentId} className="rounded bg-[#f5f8f5] px-2 py-1">
              {item.carrier ?? "Carrier not recorded"}{item.trackingNumber ? ` · ${item.trackingNumber}` : ""}{item.status ? ` · ${item.status}` : ""}
              {item.trackingUrl && <> · <a className="underline" href={item.trackingUrl} target="_blank" rel="noreferrer">Track</a></>}
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="mt-2 text-[#52635b]">{message}</p>
    </section>
  );
}
