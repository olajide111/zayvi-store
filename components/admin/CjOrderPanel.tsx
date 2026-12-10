"use client";

import { useState } from "react";
import { buildCjOrder, type CjOrderInput } from "@/lib/discovery/cj-order";

/**
 * Review-first CJ ordering. It builds the order for you to check, and can create it at CJ as an
 * UNPAID order (sandbox by default). It never pays: paying is a separate step that is not built yet.
 */
export default function CjOrderPanel({ base }: { base: Omit<CjOrderInput, "logisticName" | "sandbox"> }) {
  const [logisticName, setLogisticName] = useState("");
  const [sandbox, setSandbox] = useState(true);
  const [copied, setCopied] = useState(false);
  const [from, setFrom] = useState("CN");
  const [confirmReal, setConfirmReal] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const prep = buildCjOrder({ ...base, logisticName, sandbox, fromCountryCode: from });
  const text = prep.payload ? JSON.stringify(prep.payload, null, 2) : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function create() {
    if (!prep.payload || sending) return;
    setSending(true);
    setResult(null);
    try {
      const response = await fetch("/api/admin/discovery/connectors/cj/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...prep.payload, ...(sandbox ? {} : { confirmReal: true }) }),
      });
      const data = (await response.json().catch(() => null)) as { error?: string; created?: { cjOrderId: string; sandbox: boolean } } | null;
      if (response.ok && data?.created) {
        setResult({ ok: true, message: `${data.created.sandbox ? "Test order" : "Order"} created at CJ, not paid. CJ order number: ${data.created.cjOrderId}. Copy it into the tracking box below.` });
      } else {
        setResult({ ok: false, message: data?.error ?? "CJ did not create the order." });
      }
    } catch {
      setResult({ ok: false, message: "Could not reach Zayvi. Try again." });
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-5" aria-labelledby="cj-order-prep">
      <h2 id="cj-order-prep" className="text-sm font-semibold">Create CJ order (not paid)</h2>
      <p className="mt-1 text-xs text-[#52635b]">
        Builds the order CJ needs from this paid order so you can check it, and can create it at CJ as an unpaid
        order. No money moves from here: you pay the order on CJ yourself until paying from Zayvi is built.
      </p>
      <label className="mt-3 block text-xs font-semibold text-[#215241]">
        CJ shipping method
        <input
          value={logisticName}
          onChange={(event) => { setLogisticName(event.target.value); setCopied(false); }}
          placeholder="Shipping method name from CJ"
          className="mt-1 block min-h-11 w-full rounded-xl border border-gray-200 px-4 py-2 text-base font-normal"
        />
      </label>
      <label className="mt-3 block text-xs font-semibold text-[#215241]">
        Ships from
        <select value={from} onChange={(event) => { setFrom(event.target.value); setResult(null); }} className="mt-1 block min-h-11 w-full rounded-xl border border-gray-200 px-4 py-2 text-base font-normal">
          <option value="CN">China (CN)</option>
          <option value="US">United States (US)</option>
          <option value="GB">United Kingdom (GB)</option>
        </select>
      </label>
      <label className="mt-3 flex items-center gap-2 text-xs">
        <input type="checkbox" checked={sandbox} onChange={(event) => { setSandbox(event.target.checked); setConfirmReal(false); setResult(null); }} />
        Test order (CJ sandbox). Untick only for a real order.
      </label>
      {prep.problems.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 rounded-xl border border-amber-100 bg-amber-50 p-3 pl-6 text-xs text-amber-800">
          {prep.problems.map((problem) => <li key={problem}>{problem}</li>)}
        </ul>
      )}
      {prep.ok && (
        <>
          <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-gray-50 p-3 text-xs">{text}</pre>
          <button type="button" onClick={() => void copy()} className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white">
            {copied ? "Copied" : "Copy order"}
          </button>
          {!sandbox && (
            <label className="mt-3 flex items-center gap-2 text-xs">
              <input type="checkbox" checked={confirmReal} onChange={(event) => setConfirmReal(event.target.checked)} />
              Create a real order at CJ (unpaid).
            </label>
          )}
          <button
            type="button"
            onClick={() => void create()}
            disabled={sending || (!sandbox && !confirmReal)}
            className="ml-2 mt-3 rounded-lg border border-emerald-700 px-4 py-2 text-xs font-semibold text-emerald-800 disabled:opacity-50"
          >
            {sending ? "Creating..." : sandbox ? "Create test order at CJ" : "Create order at CJ"}
          </button>
          {result && (
            <p role="status" className={`mt-3 rounded-xl p-3 text-xs ${result.ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>{result.message}</p>
          )}
        </>
      )}
    </section>
  );
}
