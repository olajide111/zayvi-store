"use client";

import { useState } from "react";
import type { CjOrderStatus } from "@/lib/discovery/live/cj-order-status";

export type TrackingSuggestion = { carrier: string | null; trackingNumber: string | null };

const STORAGE_PREFIX = "zayvi.admin.cjOrder.";

function remembered(orderNumber: string): string {
  try {
    return window.localStorage.getItem(STORAGE_PREFIX + orderNumber) ?? "";
  } catch {
    return "";
  }
}

function remember(orderNumber: string, cjOrderId: string) {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + orderNumber, cjOrderId);
  } catch {
    /* a convenience only */
  }
}

/**
 * Looks up one CJ order (read only) and offers its tracking for the dispatch form.
 * Nothing is sent to CJ except the order number you type, and nothing is recorded
 * until you press the dispatch button yourself.
 */
export default function CjTrackingPanel({
  orderNumber,
  onUse,
  save,
}: {
  orderNumber: string;
  onUse: (suggestion: TrackingSuggestion) => void;
  /** When given, the panel can save the CJ order number on that supplier allocation. */
  save?: { orderId: string; allocationId: string; productName: string; savedCjOrderId: string | null; onSaved: () => void };
}) {
  const [cjOrderId, setCjOrderId] = useState(() => save?.savedCjOrderId || (typeof window === "undefined" ? "" : remembered(orderNumber)));
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [saveError, setSaveError] = useState("");
  const [status, setStatus] = useState<CjOrderStatus | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function check() {
    setBusy(true);
    setError("");
    setStatus(null);
    try {
      const response = await fetch("/api/admin/discovery/connectors/cj/order-status", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderId: cjOrderId.trim() }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.status) throw new Error(payload?.error || "Could not read the order from CJ.");
      setStatus(payload.status as CjOrderStatus);
      remember(orderNumber, cjOrderId.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the order from CJ.");
    } finally {
      setBusy(false);
    }
  }

  async function saveOnAllocation() {
    if (!save) return;
    setSaving(true);
    setSaveMessage("");
    setSaveError("");
    try {
      const response = await fetch(`/api/admin/orders/${encodeURIComponent(save.orderId)}/fulfilment-plan/allocations/${encodeURIComponent(save.allocationId)}/cj-tracking`, {
        method: "PUT",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cjOrderId: cjOrderId.trim() }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Could not save the CJ order on this allocation.");
      setSaveMessage(payload?.trackingRecorded
        ? "Saved the CJ order number and its tracking on this allocation. It is not dispatched yet."
        : "Saved the CJ order number on this allocation. Tracking will be saved when you check again after CJ ships it.");
      save.onSaved();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save the CJ order on this allocation.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-5" aria-labelledby="cj-tracking">
      <h2 id="cj-tracking" className="text-sm font-semibold">Check the CJ order and get tracking (read only)</h2>
      <p className="mt-1 text-xs text-[#52635b]">
        After you place and pay the order in your CJ account, type CJ&apos;s order number here. This only asks CJ for the
        order&apos;s status and tracking. It does not create, pay or change anything at CJ.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 text-xs font-semibold text-[#215241]">
          CJ order number
          <input
            value={cjOrderId}
            onChange={(event) => setCjOrderId(event.target.value)}
            maxLength={64}
            className="mt-1 block min-h-11 w-full rounded-xl border border-gray-200 px-4 py-2 text-base font-normal"
          />
        </label>
        <button
          type="button"
          onClick={() => void check()}
          disabled={busy || !cjOrderId.trim()}
          className="min-h-11 rounded-xl bg-[#215241] px-5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Checking…" : "Check at CJ"}
        </button>
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}

      {status && (
        <div className="mt-4 rounded-xl border border-[#dfe6e1] bg-[#f6f9f7] p-4 text-sm" role="status">
          <div className="font-semibold">{status.statusLabel}</div>
          <dl className="mt-2 grid gap-1 text-xs text-[#52635b] sm:grid-cols-[auto_1fr] sm:gap-x-4">
            <dt>Carrier</dt><dd>{status.carrier ?? "Not given yet"}</dd>
            <dt>Tracking number</dt><dd>{status.trackingNumber ?? "Not given yet"}</dd>
            {status.trackingUrl && (
              <>
                <dt>Tracking page</dt>
                <dd><a href={status.trackingUrl} target="_blank" rel="noreferrer noopener" className="font-semibold underline">Open tracking</a></dd>
              </>
            )}
          </dl>
          {save && (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => void saveOnAllocation()}
                disabled={saving}
                className="min-h-11 rounded-xl border border-[#215241] px-4 text-sm font-semibold text-[#215241] disabled:opacity-50"
              >
                {saving ? "Saving…" : `Save this CJ order on: ${save.productName}`}
              </button>
              {saveMessage && <p role="status" className="mt-2 text-xs text-[#215241]">{saveMessage}</p>}
              {saveError && <p role="alert" className="mt-2 text-xs text-red-700">{saveError}</p>}
            </div>
          )}
          {status.readyToRecord ? (
            <button
              type="button"
              onClick={() => onUse({ carrier: status.carrier, trackingNumber: status.trackingNumber })}
              className="mt-3 min-h-11 rounded-xl border border-[#215241] px-4 text-sm font-semibold text-[#215241]"
            >
              Fill the dispatch form below
            </button>
          ) : (
            <p className="mt-3 text-xs text-[#52635b]">Tracking is not ready yet. Check again later.</p>
          )}
        </div>
      )}
    </section>
  );
}
