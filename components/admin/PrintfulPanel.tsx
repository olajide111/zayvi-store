"use client";

import { useState, type FormEvent } from "react";

type Field = "externalId" | "name" | "address1" | "city" | "zip" | "countryCode" | "stateCode" | "variantId" | "quantity" | "fileUrl" | "placement";
const empty: Record<Field, string> = {
  externalId: "", name: "", address1: "", city: "", zip: "", countryCode: "GB", stateCode: "", variantId: "", quantity: "1", fileUrl: "", placement: "default",
};

/** Connection check and draft-order form for Printful. Drafts only: there is no confirm or pay button. */
export default function PrintfulPanel() {
  const [form, setForm] = useState(empty);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (field: Field) => (event: { target: { value: string } }) => setForm((f) => ({ ...f, [field]: event.target.value }));

  async function check() {
    setStatus(null);
    try {
      const response = await fetch("/api/admin/printful/status");
      const data = (await response.json().catch(() => null)) as { connected?: boolean; error?: string } | null;
      setStatus(data?.connected
        ? { ok: true, message: "Connected to Printful." }
        : { ok: false, message: data?.error ?? "Not connected to Printful." });
    } catch {
      setStatus({ ok: false, message: "Could not reach Zayvi. Try again." });
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      const response = await fetch("/api/admin/printful/create-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          externalId: form.externalId.trim(),
          recipient: {
            name: form.name.trim(), address1: form.address1.trim(), city: form.city.trim(), zip: form.zip.trim(),
            countryCode: form.countryCode, ...(form.stateCode.trim() ? { stateCode: form.stateCode.trim() } : {}),
          },
          items: [{ variantId: Number(form.variantId), quantity: Number(form.quantity), fileUrl: form.fileUrl.trim(), placement: form.placement }],
        }),
      });
      const data = (await response.json().catch(() => null)) as { error?: string; created?: { printfulOrderId: number } } | null;
      setResult(response.ok && data?.created
        ? { ok: true, message: `Draft created in Printful (order ${data.created.printfulOrderId}). It is not confirmed or paid. Review or delete it in Printful.` }
        : { ok: false, message: data?.error ?? "Printful did not create the draft." });
    } catch {
      setResult({ ok: false, message: "Could not reach Zayvi. Try again." });
    } finally {
      setBusy(false);
    }
  }

  const input = "mt-1 block min-h-11 w-full rounded-xl border border-gray-200 px-4 py-2 text-base font-normal";
  const label = "mt-3 block text-xs font-semibold text-[#215241]";

  return (
    <div className="mt-6 space-y-6">
      <section className="rounded-2xl border border-gray-200 bg-white p-5" aria-labelledby="pf-status">
        <h2 id="pf-status" className="text-sm font-semibold">Connection</h2>
        <button type="button" onClick={() => void check()} className="mt-3 rounded-lg border border-emerald-700 px-4 py-2 text-xs font-semibold text-emerald-800">
          Check Printful connection
        </button>
        {status && <p role="status" className={`mt-3 rounded-xl p-3 text-xs ${status.ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>{status.message}</p>}
      </section>

      <form onSubmit={(event) => void submit(event)} className="rounded-2xl border border-gray-200 bg-white p-5" aria-labelledby="pf-draft">
        <h2 id="pf-draft" className="text-sm font-semibold">Create a draft order (not confirmed, not paid)</h2>
        <label className={label}>Order reference (letters, numbers, - and _)<input className={input} value={form.externalId} onChange={set("externalId")} required /></label>
        <label className={label}>Recipient name<input className={input} value={form.name} onChange={set("name")} required /></label>
        <label className={label}>Address<input className={input} value={form.address1} onChange={set("address1")} required /></label>
        <label className={label}>City<input className={input} value={form.city} onChange={set("city")} required /></label>
        <label className={label}>Postcode<input className={input} value={form.zip} onChange={set("zip")} required /></label>
        <label className={label}>Country
          <select className={input} value={form.countryCode} onChange={set("countryCode")}>
            <option value="GB">United Kingdom</option>
            <option value="US">United States</option>
            <option value="NG">Nigeria</option>
          </select>
        </label>
        {form.countryCode === "US" && <label className={label}>State code (for example CA)<input className={input} value={form.stateCode} onChange={set("stateCode")} /></label>}
        <label className={label}>Printful variant ID<input className={input} inputMode="numeric" value={form.variantId} onChange={set("variantId")} required /></label>
        <label className={label}>Quantity (1 to 100)<input className={input} inputMode="numeric" value={form.quantity} onChange={set("quantity")} required /></label>
        <label className={label}>Print area
          <select className={input} value={form.placement} onChange={set("placement")}>
            <option value="default">Front (default)</option>
            <option value="back">Back</option>
            <option value="front_dtf">Front, DTFlex</option>
            <option value="back_dtf">Back, DTFlex</option>
            <option value="front_dtf_hat">Cap front, DTFlex</option>
            <option value="chest_left_dtf">Left chest, DTFlex (polo)</option>
          </select>
        </label>
        <label className={label}>Design file link (public https address)<input className={input} type="url" value={form.fileUrl} onChange={set("fileUrl")} required /></label>
        <button type="submit" disabled={busy} className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
          {busy ? "Creating..." : "Create draft in Printful"}
        </button>
        {result && <p role="status" className={`mt-3 rounded-xl p-3 text-xs ${result.ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>{result.message}</p>}
      </form>
    </div>
  );
}
