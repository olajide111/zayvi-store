"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { adminAction } from "@/components/admin/AdminPageHeading";
import type { MarketCostSettings } from "@/lib/discovery/cost-settings";
import { DEFAULT_MIN_MARGIN_PERCENT, watchProduct, type WatchLevel, type WatchResult } from "@/lib/discovery/cost-watch";
import type { CjProductCheckOutcome } from "@/lib/discovery/live/cj-product-check";

const MIN_MARGIN_KEY = "zayvi.admin.costWatchMinMargin.v1";
const BATCH = 8;
/** Keeps one run to about a minute. Run it again for the rest. */
const MAX_PER_RUN = 40;

type WatchedProduct = { id: string; name: string; price: number };
type Candidate = {
  externalProductId?: string;
  supplierName?: string;
  marketCode?: string;
  unitCost?: number | null;
  approvedProductId?: string | null;
  originalUnitCostUsd?: number | null;
};
type Row = {
  product: WatchedProduct;
  externalProductId: string;
  savedCost: number | null;
  originalUsdCost: number | null;
  outcome: CjProductCheckOutcome | null;
  watch: WatchResult | null;
  stockTotal: number | null;
};

const LEVEL_LABEL: Record<WatchLevel, string> = { act: "Act now", watch: "Watch", ok: "OK" };
const LEVEL_STYLE: Record<WatchLevel, string> = {
  act: "bg-[#fbe4e0] text-[#8a2417]",
  watch: "bg-[#fdf1d6] text-[#7a5200]",
  ok: "bg-[#e3f1e6] text-[#215241]",
};
const ORDER: Record<WatchLevel, number> = { act: 0, watch: 1, ok: 2 };

function readMinMargin(): string {
  try {
    const saved = window.localStorage.getItem(MIN_MARGIN_KEY);
    return saved && Number(saved) >= 0 ? saved : String(DEFAULT_MIN_MARGIN_PERCENT);
  } catch {
    return String(DEFAULT_MIN_MARGIN_PERCENT);
  }
}

/**
 * Products page: compares each live CJ product with CJ's price and stock today, and warns when the
 * cost has risen, stock is gone or the margin has dropped below a minimum. Read only: it changes
 * no price, publishes nothing and orders nothing. Margins use the UK Cost settings saved in this browser.
 */
export default function CjCostWatchPanel({ products, settings }: { products: WatchedProduct[]; settings: MarketCostSettings | undefined }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Read once. The input only renders after the panel is opened, so server and browser output match.
  const [minMargin, setMinMargin] = useState(readMinMargin);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const rate = settings?.usdRate ?? null;
  const ready = Boolean(settings && rate && rate > 0);

  function changeMinMargin(value: string) {
    setMinMargin(value);
    try {
      window.localStorage.setItem(MIN_MARGIN_KEY, value);
    } catch {
      /* storage blocked: the minimum is simply not remembered */
    }
  }

  async function run() {
    if (!settings || !ready) return;
    setBusy(true);
    setError("");
    setNote("");
    setRows([]);
    const min = Number(minMargin) >= 0 && minMargin.trim() !== "" ? Number(minMargin) : DEFAULT_MIN_MARGIN_PERCENT;
    try {
      setProgress("Finding your CJ products…");
      const response = await fetch("/api/admin/discovery/candidates?status=approved", { credentials: "include", cache: "no-store" });
      if (response.status === 401) {
        router.push("/admin");
        return;
      }
      if (!response.ok) throw new Error("Could not load the approved CJ products.");
      const payload = await response.json();
      const candidates: Candidate[] = Array.isArray(payload?.candidates) ? payload.candidates : [];
      const byProduct = new Map(products.map((product) => [product.id, product]));
      const work: Row[] = [];
      for (const candidate of candidates) {
        const product = candidate.approvedProductId ? byProduct.get(candidate.approvedProductId) : undefined;
        if (!product || !candidate.externalProductId) continue;
        if (!/cj/i.test(candidate.supplierName ?? "") || candidate.marketCode !== "GB") continue;
        if (work.some((row) => row.product.id === product.id)) continue;
        work.push({
          product,
          externalProductId: candidate.externalProductId,
          savedCost: typeof candidate.unitCost === "number" ? candidate.unitCost : null,
          originalUsdCost: typeof candidate.originalUnitCostUsd === "number" ? candidate.originalUnitCostUsd : null,
          outcome: null,
          watch: null,
          stockTotal: null,
        });
      }
      if (work.length === 0) {
        setNote("No live UK products from CJ were found to check.");
        return;
      }
      const limited = work.slice(0, MAX_PER_RUN);
      if (work.length > limited.length) setNote(`Checked the first ${limited.length} of ${work.length} products. Run it again later for the rest.`);

      const done: Row[] = [];
      for (let start = 0; start < limited.length; start += BATCH) {
        const batch = limited.slice(start, start + BATCH);
        setProgress(`Checking ${Math.min(start + batch.length, limited.length)} of ${limited.length} with CJ…`);
        const check = await fetch("/api/admin/discovery/connectors/cj/product-check", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ externalProductIds: batch.map((row) => row.externalProductId), recordCosts: true }),
        });
        const body = await check.json().catch(() => ({}));
        if (check.status === 401) {
          router.push("/admin");
          return;
        }
        if (!check.ok) throw new Error(body?.error || "CJ Dropshipping request failed.");
        const outcomes: CjProductCheckOutcome[] = Array.isArray(body?.results) ? body.results : [];
        for (const row of batch) {
          const outcome = outcomes.find((item) => item.externalProductId === row.externalProductId) ?? null;
          const watch = outcome && outcome.ok
            ? watchProduct({
                savedCost: row.savedCost,
                originalUsdCost: row.originalUsdCost,
                liveUsdCost: outcome.check.usdCost,
                onSale: outcome.check.onSale,
                stockTotal: outcome.check.stockTotal,
                sellingPrice: row.product.price,
                settings,
                currency: "GBP",
                minMarginPercent: min,
              })
            : null;
          done.push({ ...row, outcome, watch, stockTotal: outcome && outcome.ok ? outcome.check.stockTotal : null });
        }
        setRows([...done]);
      }
      setProgress("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The check did not finish.");
    } finally {
      setBusy(false);
      setProgress((current) => (current.startsWith("Checking") || current.startsWith("Finding") ? "" : current));
    }
  }

  const sorted = [...rows].sort((a, b) => {
    const la = a.watch ? ORDER[a.watch.level] : 1;
    const lb = b.watch ? ORDER[b.watch.level] : 1;
    return la - lb || a.product.name.localeCompare(b.product.name);
  });
  const needAttention = rows.filter((row) => row.watch && row.watch.level !== "ok").length;

  return (
    <section aria-label="Check CJ cost and stock" className="mt-6 rounded-2xl border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#172a21]">Check CJ cost and stock</h2>
          <p className="text-xs text-[#52635b]">See whether CJ&apos;s price or stock has changed for your live UK products. Nothing is changed.</p>
        </div>
        <button type="button" className={adminAction} onClick={() => setOpen((value) => !value)} aria-expanded={open}>
          {open ? "Hide" : "Open"}
        </button>
      </div>

      {open && (
        <div className="mt-4">
          {!ready ? (
            <p className="text-xs text-[#52635b]">
              Save UK Cost settings, including the US dollar rate, on the Discovery ranking page first. The check needs them to work out your margin.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-xs font-semibold text-[#172a21]">
                  Lowest margin you accept (%)
                  <input
                    className="mt-1 block min-h-11 w-32 rounded-xl border border-gray-200 bg-white px-3 py-2 text-base"
                    inputMode="decimal"
                    value={minMargin}
                    onChange={(event) => changeMinMargin(event.target.value)}
                  />
                </label>
                <button type="button" className={adminAction} disabled={busy} onClick={() => void run()}>
                  {busy ? "Checking…" : "Check against CJ now"}
                </button>
                <span className="text-xs text-[#52635b]">Uses 1 US dollar = {rate} pounds from Cost settings.</span>
              </div>
              <div role="status" aria-live="polite" className="mt-3 text-xs text-[#52635b]">{progress}</div>
            </>
          )}
          {error && <p role="alert" className="mt-3 rounded-lg bg-[#fbe4e0] px-3 py-2 text-xs text-[#8a2417]">{error}</p>}
          {note && <p className="mt-3 text-xs text-[#52635b]">{note}</p>}

          {sorted.length > 0 && (
            <>
              <p className="mt-4 text-sm font-semibold text-[#172a21]">
                {needAttention === 0 ? "Nothing needs attention." : `${needAttention} of ${sorted.length} need a look.`}
              </p>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <caption className="sr-only">Live CJ products compared with CJ today</caption>
                  <thead>
                    <tr className="border-b border-[#dbe5dd] text-xs text-[#52635b]">
                      <th scope="col" className="py-2 pr-3 font-semibold">Product</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">Your price</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">Cost saved</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">CJ cost now</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">Margin</th>
                      <th scope="col" className="py-2 pr-3 font-semibold">CJ stock</th>
                      <th scope="col" className="py-2 font-semibold">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sorted.map((row) => (
                      <tr key={row.product.id} className="border-b border-[#eef2ef] align-top">
                        <th scope="row" className="py-2 pr-3 font-medium text-[#172a21]">{row.product.name}</th>
                        <td className="py-2 pr-3 tabular-nums">£{row.product.price.toFixed(2)}</td>
                        <td className="py-2 pr-3 tabular-nums">
                          {row.savedCost === null ? "Not saved" : `£${row.savedCost.toFixed(2)}`}
                          {row.originalUsdCost !== null && <span className="block text-xs text-[#52635b]">${row.originalUsdCost.toFixed(2)} at import</span>}
                        </td>
                        <td className="py-2 pr-3 tabular-nums">
                          {row.watch?.liveCost == null ? "Unknown" : `£${row.watch.liveCost.toFixed(2)}`}
                          {row.watch?.costChangePercent != null && (
                            <span className="block text-xs text-[#52635b]">{row.watch.costChangePercent > 0 ? "+" : ""}{row.watch.costChangePercent}%</span>
                          )}
                        </td>
                        <td className="py-2 pr-3 tabular-nums">
                          {row.watch?.marginNow == null ? "Unknown" : `${row.watch.marginNow}%`}
                          {row.watch?.marginBefore != null && <span className="block text-xs text-[#52635b]">was {row.watch.marginBefore}%</span>}
                        </td>
                        <td className="py-2 pr-3 tabular-nums">{row.stockTotal === null ? "Unknown" : row.stockTotal}</td>
                        <td className="py-2">
                          {row.outcome && !row.outcome.ok ? (
                            <span className="text-xs text-[#52635b]">{row.outcome.message}</span>
                          ) : row.watch ? (
                            <>
                              <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${LEVEL_STYLE[row.watch.level]}`}>{LEVEL_LABEL[row.watch.level]}</span>
                              {row.watch.reasons.map((reason) => (
                                <span key={reason} className="mt-1 block text-xs text-[#52635b]">{reason}</span>
                              ))}
                            </>
                          ) : (
                            <span className="text-xs text-[#52635b]">Not checked</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-[#52635b]">
                Where the import price in US dollars was recorded, the cost change compares dollars with dollars; otherwise it uses the saved rate, so part of a change may be the rate moving. Each check also saves CJ&apos;s latest price on the product. Margin counts the cost, shipping, packing and payment fee from Cost settings. It leaves out customs, marketing and returns, so real profit is lower. To change a price, use Edit on the product.
              </p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
