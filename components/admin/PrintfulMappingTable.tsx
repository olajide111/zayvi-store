"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { HAMMY_VARIANT_MAP, HELD_FULFILMENT_ITEMS, NIGERIA_OFF_REASON, hammyPrintProductName, summariseVariantCheck, type FulfilmentMarket, type VariantCheckResult } from "@/lib/hammy-fulfilment-map";

type Results = Record<string, VariantCheckResult | { error: string }>;

const gbp = (value: number | null) => (value === null ? "–" : `£${value.toFixed(2)}`);
const days = (min: number | null, max: number | null) => (min === null && max === null ? "–" : min === max || max === null ? `${min} days` : `${min}–${max} days`);

/** Hammy SKU -> Printful variant mapping with live read-only checks. Nothing here creates, confirms or pays an order. */
export default function PrintfulMappingTable() {
  const [results, setResults] = useState<Results>({});
  const [busy, setBusy] = useState("");
  const stop = useRef(false);

  async function check(sku: string, market: FulfilmentMarket) {
    const key = `${sku}:${market}`;
    try {
      const response = await fetch("/api/admin/printful/check-variant", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ sku, market }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setResults(current => ({ ...current, [key]: { error: payload?.error || "Could not check this variant." } }));
        return response.status === 401 || response.status === 503 ? "stop" : "next";
      }
      setResults(current => ({ ...current, [key]: payload as VariantCheckResult }));
    } catch {
      setResults(current => ({ ...current, [key]: { error: "Could not reach the server." } }));
    }
    return "next";
  }

  async function checkOne(sku: string, market: FulfilmentMarket) {
    setBusy(`${sku}:${market}`);
    await check(sku, market);
    setBusy("");
  }

  async function checkAll(market: FulfilmentMarket) {
    stop.current = false;
    setBusy(`all:${market}`);
    for (const item of HAMMY_VARIANT_MAP) {
      if (stop.current) break;
      if ((await check(item.sku, market)) === "stop") break;
      await new Promise(resolve => setTimeout(resolve, 400));
    }
    setBusy("");
  }

  const verifiedUk = HAMMY_VARIANT_MAP.filter(item => { const r = results[`${item.sku}:GB`]; return r && !("error" in r) && summariseVariantCheck(r).verified; }).length;

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" disabled={busy !== ""} onClick={() => checkAll("GB")} className="rounded-xl bg-[#23432d] px-3 py-2 font-medium text-white disabled:opacity-60">{busy === "all:GB" ? "Checking UK…" : "Check all UK variants"}</button>
        {busy.startsWith("all:") && <button type="button" onClick={() => { stop.current = true; }} className="rounded-xl border border-gray-200 px-3 py-2 font-medium">Stop</button>}
        <Link href="/admin/printful" prefetch={false} className="rounded-xl border border-gray-200 px-3 py-2 font-medium">Printful drafts</Link>
      </div>
      <p role="status" className="mt-3 text-xs text-[#52635b]">UK verified: {verifiedUk} of {HAMMY_VARIANT_MAP.length} variants. Checks are read only and use a UK test address. Nigeria stays off: {NIGERIA_OFF_REASON}</p>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[960px] text-left text-xs">
          <caption className="sr-only">Hammy SKU to Printful variant mapping</caption>
          <thead><tr className="border-b border-gray-200 text-[#52635b]">{["SKU", "Product", "Colour / size", "Variant ID", "Artwork and placement", "UK status", "Production", "Shipping", "Delivery", ""].map(h => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {HAMMY_VARIANT_MAP.map(item => {
              const result = results[`${item.sku}:GB`];
              const summary = result && !("error" in result) ? summariseVariantCheck(result) : null;
              return (
                <tr key={item.sku} className="border-b border-gray-100 align-top">
                  <td className="py-2 pr-3 font-mono">{item.sku}</td>
                  <td className="py-2 pr-3">{hammyPrintProductName(item.productId)}</td>
                  <td className="py-2 pr-3">{item.colour} / {item.size}</td>
                  <td className="py-2 pr-3">{item.printfulVariantId}</td>
                  <td className="py-2 pr-3"><a className="underline" href={item.artworkUrl} target="_blank" rel="noreferrer">{item.artworkLabel}</a><br />{item.placement === "default" ? "front" : item.placement}</td>
                  <td className="py-2 pr-3">{result && "error" in result ? <span className="text-red-700">{result.error}</span> : summary ? <span className={summary.verified ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>{summary.label}</span> : "Not checked"}</td>
                  <td className="py-2 pr-3">{summary ? gbp(summary.productionCost) : "–"}</td>
                  <td className="py-2 pr-3">{summary?.cheapestShipping ? `${gbp(summary.cheapestShipping.rate)} ${summary.cheapestShipping.name}` : "–"}</td>
                  <td className="py-2 pr-3">{summary?.cheapestShipping ? days(summary.cheapestShipping.minDays, summary.cheapestShipping.maxDays) : "–"}</td>
                  <td className="py-2"><button type="button" disabled={busy !== ""} onClick={() => checkOne(item.sku, "GB")} className="rounded-lg border border-gray-200 px-2 py-1 disabled:opacity-60" aria-label={`Check ${item.sku} for the UK`}>Check UK</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h2 className="mt-6 text-sm font-semibold">Held out of the sellable range</h2>
      <ul className="mt-2 list-disc pl-5 text-xs text-[#52635b]">
        {HELD_FULFILMENT_ITEMS.map(item => <li key={item.name}><span className="font-medium text-[#202923]">{item.name}</span>{item.printfulVariantId ? ` (variant ${item.printfulVariantId})` : ""}: {item.reason}</li>)}
      </ul>
    </div>
  );
}
