"use client";

import { useState } from "react";
import { buildCjOrder, type CjOrderInput } from "@/lib/discovery/cj-order";

/**
 * Review-first CJ order preparation. It only builds the order for you to check and copy.
 * It does not contact CJ, does not pay, and never touches the CJ key.
 */
export default function CjOrderPanel({ base }: { base: Omit<CjOrderInput, "logisticName" | "sandbox"> }) {
  const [logisticName, setLogisticName] = useState("");
  const [sandbox, setSandbox] = useState(true);
  const [copied, setCopied] = useState(false);
  const prep = buildCjOrder({ ...base, logisticName, sandbox });
  const text = prep.payload ? JSON.stringify(prep.payload, null, 2) : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-5" aria-labelledby="cj-order-prep">
      <h2 id="cj-order-prep" className="text-sm font-semibold">Prepare CJ order (review only)</h2>
      <p className="mt-1 text-xs text-[#52635b]">
        Builds the order CJ needs from this paid order so you can check it. It is set to &quot;create only, do not
        pay&quot;. Nothing is sent to CJ and no money moves from here. Sending it to CJ automatically is not built yet.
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
      <label className="mt-3 flex items-center gap-2 text-xs">
        <input type="checkbox" checked={sandbox} onChange={(event) => setSandbox(event.target.checked)} />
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
        </>
      )}
    </section>
  );
}
