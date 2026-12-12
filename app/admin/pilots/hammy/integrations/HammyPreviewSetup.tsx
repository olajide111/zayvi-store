"use client";

import { useState } from "react";

export default function HammyPreviewSetup() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  async function provision() {
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const response = await fetch("/api/admin/hammy/provision", { method: "POST" });
      const payload = await response.json();
      const result = payload?.hammy;
      if (!response.ok || result?.slug !== "hammy" || typeof result.products !== "number") {
        setFailed(true);
        setMessage(typeof payload?.error === "string" ? payload.error : "Hammy setup could not be verified.");
        return;
      }
      setMessage(`Hammy’s UK Preview catalogue is ready. ${result.products} products configured.`);
    } catch {
      setFailed(true);
      setMessage("Hammy setup could not be completed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border bg-white p-5 sm:p-6" aria-labelledby="hammy-preview-setup">
      <h2 id="hammy-preview-setup" className="font-semibold">UK Preview catalogue</h2>
      <p className="mt-2 text-sm text-slate-600">Create or refresh Hammy’s separate catalogue for private UK checkout tests.</p>
      <button type="button" className="mt-4 min-h-11 rounded-lg bg-[#2846c8] px-4 text-sm font-semibold text-white disabled:opacity-60" disabled={busy} onClick={provision}>
        {busy ? "Setting up Hammy…" : "Set up Hammy Preview catalogue"}
      </button>
      {message && <p className={`mt-3 text-sm ${failed ? "text-red-800" : "text-green-800"}`} role={failed ? "alert" : "status"}>{message}</p>}
    </section>
  );
}
