"use client";

import { useState } from "react";

import type { CjFreight, CjFulfilmentRequest, CjVariant } from "@/lib/discovery/live/cj-fulfilment";

async function check(input: CjFulfilmentRequest) {
  const response = await fetch("/api/admin/discovery/connectors/cj/fulfilment", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Could not check CJ stock or shipping.");
  return payload as { variants?: CjVariant[]; freight?: CjFreight[] };
}

export default function CjFulfilmentCheck({ productId, market }: { productId: string; market: "GB" | "NG" }) {
  const [variants, setVariants] = useState<CjVariant[] | null>(null);
  const [variantId, setVariantId] = useState("");
  const [origin, setOrigin] = useState("");
  const [freight, setFreight] = useState<CjFreight[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const variant = variants?.find(item => item.id === variantId);
  const inStock = variant?.warehouses.filter(row => row.quantity > 0) ?? [];

  async function run(input: CjFulfilmentRequest) {
    setBusy(true);
    setError("");
    setFreight(null);
    try {
      const result = await check(input);
      if (input.action === "variants") {
        const incoming = result.variants ?? [];
        setVariants(incoming);
        setVariantId(incoming[0]?.id ?? "");
        setOrigin("");
      } else {
        setFreight(result.freight ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check CJ stock or shipping.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 grid min-w-52 gap-2 text-xs font-normal">
      <button type="button" className="w-fit underline" disabled={busy}
        onClick={() => void run({ action: "variants", productId })}>
        {variants === null ? "Check variant stock" : "Refresh variant stock"}
      </button>
      {variants?.length === 0 && <p>CJ returned no variants for this product.</p>}
      {variant && <>
        <label className="grid gap-1">
          Variant
          <select className="rounded border border-gray-300 p-1" value={variantId} disabled={busy}
            onChange={event => { setVariantId(event.target.value); setOrigin(""); setFreight(null); setError(""); }}>
            {variants?.map(item => <option key={item.id} value={item.id}>{item.label}{item.sku ? ` · ${item.sku}` : ""}</option>)}
          </select>
        </label>
        <p>Variant price {variant.unitUsd === null ? "unavailable" : `USD ${variant.unitUsd.toFixed(2)}`}.</p>
        {variant.warehouses.length > 0
          ? <p>CJ-reported stock by country: {variant.warehouses.map(row => `${row.country} ${row.quantity}`).join(", ")}.</p>
          : <p>CJ did not report stock by country for this variant.</p>}
        {inStock.length > 0 && <>
          <label className="grid gap-1">
            Ship from
            <select className="rounded border border-gray-300 p-1" value={origin} disabled={busy}
              onChange={event => { setOrigin(event.target.value); setFreight(null); setError(""); }}>
              <option value="">Select a country</option>
              {inStock.map(row => <option key={row.country} value={row.country}>{row.country}</option>)}
            </select>
          </label>
          <button type="button" className="w-fit underline" disabled={busy || !origin}
            onClick={() => void run({ action: "quote", variantId, origin, market })}>
            Estimate shipping to {market === "GB" ? "the UK" : "Nigeria"}
          </button>
        </>}
      </>}
      {busy && <p role="status">Checking with CJ…</p>}
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {freight && (
        <div role="status">
          {freight.length
            ? <ul className="list-disc pl-4">{freight.map((option, index) => (
                <li key={`${option.name}-${index}`}>{option.name}: USD {option.priceUsd.toFixed(2)}{option.transit ? ` · transit ${option.transit}` : ""}</li>
              ))}</ul>
            : <p>CJ returned no shipping options for this route.</p>}
          <p className="mt-1">Estimate for one unit before duties and taxes. Confirm with CJ for the delivery address.</p>
        </div>
      )}
    </div>
  );
}
