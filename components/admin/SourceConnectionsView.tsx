"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import CjFulfilmentCheck from "./CjFulfilmentCheck";

import AdminPageHeading, { adminAction, adminPrimaryAction } from "@/components/admin/AdminPageHeading";
import { loadSavedCostSettings } from "@/lib/discovery/cost-settings-storage";

type Market = "GB" | "NG";

type Supplier = {
  id: string;
  name: string;
  marketCode: Market;
  verificationStatus: string;
  status: string;
};

type PreviewItem = {
  externalProductId: string;
  name: string;
  category: string;
  originalUnitCost: number | null;
  unitCost: number | null;
  currency: string;
  stockStatus: string;
  externalStockQuantity: number | null;
  leadTimeDays: number | null;
  listedCount: number | null;
};

type WarehouseCheck = {
  keyword: string;
  country: string;
  warehouses: Array<{ name: string; countryCode: string }>;
  warehousesError: string | null;
  variants: Array<{ label: string; query: string; totalRecords: number | null; sample: string | null; error: string | null }>;
};

type PreviewResponse = {
  totalRecords: number;
  currency: string;
  rateNote: string;
  items: PreviewItem[];
  skipped: Array<{ name: string; problems: string[] }>;
};

type SourceCard = { name: string; status: string; note: string };

/** Facts checked on 4 December 2026. See docs/team-two/source-connections.md for the sources. */
export const SOURCE_CARDS: SourceCard[] = [
  {
    name: "CJ Dropshipping",
    status: "Built, needs your key",
    note: "China-based supplier with a product, stock and delivery-time feed. Use the panel above once the key is added.",
  },
  {
    name: "Your own products",
    status: "Works now",
    note: "Add them in Products, or upload a CSV on Product discovery. They go through the same review.",
  },
  {
    name: "eBay",
    status: "Not connected",
    note: "Free developer account and licence agreement. Whether sold-item data (the demand signal) is open to new accounts is not confirmed.",
  },
  {
    name: "Amazon",
    status: "Not connected",
    note: "The older product API is deprecated and replaced by the Creators API. Who is eligible is not confirmed.",
  },
  {
    name: "AliExpress",
    status: "Not connected",
    note: "Access rules are not confirmed, so nothing has been built.",
  },
];

export const CHANNEL_CARDS: SourceCard[] = [
  {
    name: "TikTok Shop",
    status: "UK yes, Nigeria no",
    note: "The UK is on TikTok's list of selling countries (GBP). Nigeria is not on that list.",
  },
  {
    name: "Vinted",
    status: "Limited",
    note: "Its API is offered only to selected Pro sellers of second-hand luxury and designer fashion. Check Vinted's rules before listing resold goods.",
  },
  {
    name: "Facebook Marketplace and Instagram",
    status: "Partners only",
    note: "The listing API is for approved partners. A product feed or manual listing is the likelier route. Not built.",
  },
  {
    name: "Jumia (Nigeria)",
    status: "To confirm",
    note: "Its Vendor Center API manages products, orders and stock. Whether it covers your Nigeria account must be confirmed with Jumia.",
  },
];

const field = "mt-1 block min-h-11 w-full rounded-lg border border-[#cfd9d2] bg-white px-3 text-sm text-[#172a21]";
const label = "block text-sm font-semibold text-[#172a21]";

export function SourceCardList({ title, intro, cards }: { title: string; intro: string; cards: SourceCard[] }) {
  return (
    <section aria-labelledby={`${title.replace(/\s+/g, "-").toLowerCase()}-heading`} className="mt-8">
      <h2 id={`${title.replace(/\s+/g, "-").toLowerCase()}-heading`} className="text-lg font-semibold text-[#172a21]">{title}</h2>
      <p className="mt-1 text-sm text-[#52635b]">{intro}</p>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {cards.map((card) => (
          <li key={card.name} className="rounded-xl border border-[#dbe5dd] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-[#172a21]">{card.name}</p>
              <span className="rounded-full border border-[#cfd9d2] px-2.5 py-0.5 text-xs font-semibold text-[#2f4a3d]">{card.status}</span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[#52635b]">{card.note}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function money(value: number | null, currency: string) {
  return value === null ? "No price" : `${currency} ${value.toFixed(2)}`;
}

function stockText(item: PreviewItem) {
  if (item.stockStatus === "in_stock") return item.externalStockQuantity === null ? "In stock" : `In stock (${item.externalStockQuantity})`;
  if (item.stockStatus === "out_of_stock") return "Out of stock";
  return "Stock unknown";
}

export default function SourceConnectionsView() {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [market, setMarket] = useState<Market>("GB");
  const [supplierId, setSupplierId] = useState("");
  const [keyword, setKeyword] = useState("");
  const [usdRate, setUsdRate] = useState("");
  const [trendingOnly, setTrendingOnly] = useState(false);
  const [mostListedFirst, setMostListedFirst] = useState(false);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // The exchange rate saved in Cost settings (this browser) fills the box for the chosen market.
  useEffect(() => {
    const saved = loadSavedCostSettings()[market]?.usdRate;
    setUsdRate(saved ? String(saved) : "");
  }, [market]);
  const [check, setCheck] = useState<WarehouseCheck | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/admin/discovery/connectors/cj", { credentials: "include", cache: "no-store" }),
      fetch("/api/admin/suppliers", { credentials: "include", cache: "no-store" }),
    ])
      .then(async ([statusResponse, supplierResponse]) => {
        if (statusResponse.status === 401 || supplierResponse.status === 401) {
          window.location.href = "/admin";
          return;
        }
        const status = await statusResponse.json().catch(() => ({}));
        const supplierPayload = await supplierResponse.json().catch(() => ({}));
        if (cancelled) return;
        setConfigured(Boolean(status?.configured));
        setSuppliers(Array.isArray(supplierPayload?.suppliers) ? supplierPayload.suppliers : []);
      })
      .catch(() => {
        if (!cancelled) setConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const eligible = useMemo(
    () => suppliers.filter((s) => s.marketCode === market && s.verificationStatus === "verified" && s.status === "active"),
    [suppliers, market],
  );

  useEffect(() => {
    if (!eligible.some((s) => s.id === supplierId)) setSupplierId(eligible[0]?.id ?? "");
  }, [eligible, supplierId]);

  async function runCheck() {
    setChecking(true);
    setError("");
    setCheck(null);
    try {
      const response = await fetch("/api/admin/discovery/connectors/cj/warehouse-check", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ keyword, market }),
      });
      if (response.status === 401) {
        window.location.href = "/admin";
        return;
      }
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload?.error || "The CJ check failed.");
      setCheck(payload as WarehouseCheck);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The CJ check failed.");
    } finally {
      setChecking(false);
    }
  }

  async function run(mode: "preview" | "import") {
    if (mode === "preview") setPreview(null);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/discovery/connectors/cj", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode, keyword, market, usdRate: Number(usdRate), supplierId,
          stockedInMarket: false, trendingOnly, mostListedFirst, page: 1, size: 20,
          reviewedItems: mode === "import" ? preview?.items
            .filter(item => selectedIds.has(item.externalProductId))
            .map(({ externalProductId, originalUnitCost }) => ({ externalProductId, originalUnitCost })) : undefined,
        }),
      });
      if (response.status === 401) {
        window.location.href = "/admin";
        return;
      }
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (mode === "import" && response.status === 409) setPreview(null);
        throw new Error(payload?.error || "CJ Dropshipping request failed.");
      }
      if (mode === "preview") {
        const result = payload as PreviewResponse;
        setPreview(result);
        setSelectedIds(new Set(result.items.map(item => item.externalProductId)));
        const found = result.items.length;
        setNotice(
          found === 0
            ? "0 products found. Try broader words. Nothing has been saved yet."
            : `${found} product(s) found. Nothing has been saved yet.`,
        );
      } else {
        const result = payload?.result ?? {};
        setNotice(`Sent to the review queue: ${result.acceptedCount ?? 0} accepted, ${result.rejectedCount ?? 0} rejected. Nothing is published.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "CJ Dropshipping request failed.");
    } finally {
      setBusy(false);
    }
  }

  const rateValid = Number(usdRate) > 0;
  const canPreview = configured === true && rateValid && !busy;
  const canImport = canPreview && Boolean(supplierId) && preview !== null && selectedIds.size > 0;

  return (
    <main className="min-h-screen bg-[#f7f8f6] text-[#202923]">
      <AdminPageHeading
        section="Insights"
        title="Source connections"
        description="Where products come from, and where they could be sold later. Nothing here publishes a product."
      >
        <Link href="/admin/discovery" prefetch={false} className={adminAction}>Product discovery</Link>
        <Link href="/admin/suppliers" prefetch={false} className={adminAction}>Suppliers</Link>
      </AdminPageHeading>

      <section className="mx-auto max-w-[1100px] px-4 py-5 sm:px-7">
        <div className="rounded-xl border border-[#dbe5dd] bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-[#172a21]">CJ Dropshipping</h2>
            <span className="rounded-full border border-[#cfd9d2] px-2.5 py-0.5 text-xs font-semibold text-[#2f4a3d]">
              {configured === null ? "Checking" : configured ? "Key added" : "Not connected: key missing"}
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[#52635b]">
            Find products on CJ, check the price in your market, then send them to the review queue. You approve each one with your own customer price, as before. CJ prices are in US dollars, so type today&apos;s exchange rate.
          </p>

          {configured === false && (
            <p role="status" className="mt-3 rounded-lg bg-[#fff6e5] px-3 py-2 text-sm text-[#6b4a00]">
              Add the CJ API key to this environment to switch this on. Steps are in docs/team-two/source-connections.md.
            </p>
          )}

          <form className="mt-4" onSubmit={(event) => { event.preventDefault(); if (canPreview) void run("preview"); }}>
            <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cj-market" className={label}>Market</label>
              <select id="cj-market" className={field} value={market} onChange={(event) => { setMarket(event.target.value as Market); setPreview(null); }}>
                <option value="GB">UK (GBP)</option>
                <option value="NG">Nigeria (NGN)</option>
              </select>
            </div>
            <div>
              <label htmlFor="cj-supplier" className={label}>Supplier record</label>
              <select id="cj-supplier" className={field} value={supplierId} onChange={(event) => setSupplierId(event.target.value)} disabled={eligible.length === 0}>
                {eligible.length === 0 && <option value="">No verified supplier for this market</option>}
                {eligible.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              {eligible.length === 0 && (
                <p className="mt-1 text-xs text-[#52635b]">Add and verify a supplier for this market first, for example &quot;CJ Dropshipping UK&quot;.</p>
              )}
            </div>
            <div>
              <label htmlFor="cj-keyword" className={label}>Search words</label>
              <input id="cj-keyword" className={field} value={keyword} maxLength={200} onChange={(event) => { setKeyword(event.target.value); setPreview(null); }} placeholder="for example: travel bottle" />
            </div>
            <div>
              <label htmlFor="cj-rate" className={label}>Exchange rate: 1 US dollar = how many {market === "NG" ? "naira" : "pounds"}</label>
              <input id="cj-rate" className={field} inputMode="decimal" value={usdRate} onChange={(event) => { setUsdRate(event.target.value); setPreview(null); }} placeholder={market === "NG" ? "for example: 1500" : "for example: 0.78"} />
              <p className="mt-1 text-xs text-[#52635b]">Use a rate you trust. It is saved on every imported product.</p>
            </div>
            <div className="flex flex-col gap-2 sm:col-span-2">
              <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={trendingOnly} onChange={(event) => { setTrendingOnly(event.target.checked); setPreview(null); }} /> Only products CJ marks as trending</label>
              <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={mostListedFirst} onChange={(event) => { setMostListedFirst(event.target.checked); setPreview(null); }} /> Show the products other sellers list most first</label>
              <p className="text-sm text-[#52635b]">CJ cannot filter by {market === "NG" ? "Nigerian" : "UK"} stock through its search (tested 4 Dec 2026), so results may ship from China. Check delivery time on CJ before you approve a product.</p>
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <button type="submit" className={adminAction} disabled={!canPreview}>{busy ? "Working..." : "Preview from CJ"}</button>
              <button type="button" className={adminPrimaryAction} disabled={!canImport} onClick={() => void run("import")}>Send selected products to review{preview ? ` (${selectedIds.size})` : ""}</button>
            </div>
            </fieldset>
          </form>

          <div className="mt-3">
            <button type="button" className={adminAction} disabled={checking || configured !== true} onClick={() => void runCheck()}>
              {checking ? "Checking with CJ (about 10 seconds)..." : "Check the in-stock filter"}
            </button>
            <p className="mt-1 text-xs text-[#52635b]">Tries several ways of asking CJ for {market === "NG" ? "Nigeria" : "UK"} stock with your search words and shows what each returns. Saves nothing.</p>
          </div>

          {check && (
            <div className="mt-3 overflow-x-auto rounded-xl border border-[#dbe5dd] bg-white p-3">
              <p className="text-sm font-semibold text-[#172a21]">Warehouses CJ lists for your account</p>
              <p className="mt-1 text-sm text-[#52635b]">
                {check.warehousesError ? check.warehousesError : check.warehouses.length === 0 ? "CJ returned no warehouse list." : check.warehouses.map((w) => `${w.name || "?"} (${w.countryCode || "?"})`).join(", ")}
              </p>
              <table className="mt-3 w-full min-w-[560px] border-collapse text-left text-sm">
                <caption className="sr-only">Results for each way of asking CJ for in-country stock, search words: {check.keyword}</caption>
                <thead>
                  <tr className="border-b border-[#dbe5dd] text-xs text-[#52635b]">
                    <th scope="col" className="py-2 pr-3 font-semibold">Way of asking</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Products found</th>
                    <th scope="col" className="py-2 font-semibold">First product</th>
                  </tr>
                </thead>
                <tbody>
                  {check.variants.map((variant) => (
                    <tr key={variant.label} className="border-b border-[#eef2ef] align-top">
                      <th scope="row" className="py-2 pr-3 font-medium text-[#172a21]">{variant.label}</th>
                      <td className="py-2 pr-3">{variant.error ? variant.error : variant.totalRecords}</td>
                      <td className="py-2 text-[#52635b]">{variant.sample ?? "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-[#52635b]">Search words used: &quot;{check.keyword}&quot;. Send a screenshot of this table to Team Two.</p>
            </div>
          )}

          <div aria-live="polite">
            {error && <p role="alert" className="mt-3 rounded-lg bg-[#fdecec] px-3 py-2 text-sm text-[#8a1f1f]">{error}</p>}
            {notice && <p role="status" className="mt-3 rounded-lg bg-[#edf4ee] px-3 py-2 text-sm text-[#215241]">{notice}</p>}
          </div>

          {preview && preview.items.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <p className="text-xs text-[#52635b]">{preview.rateNote}. CJ lists {preview.totalRecords} matching product(s); this page shows up to 20.</p>
              <table className="mt-2 w-full min-w-[720px] border-collapse text-left text-sm">
                <caption className="sr-only">Products found on CJ Dropshipping</caption>
                <thead>
                  <tr className="border-b border-[#dbe5dd] text-xs text-[#52635b]">
                    <th scope="col" className="py-2 pr-3 font-semibold">Select</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Product</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">CJ price (USD)</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Cost in {preview.currency}</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Listed by sellers</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Stock</th>
                    <th scope="col" className="py-2 font-semibold">Delivery</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.items.map((item) => (
                    <tr key={item.externalProductId} className="border-b border-[#eef2ef] align-top">
                      <td className="py-2 pr-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${item.name}`}
                          checked={selectedIds.has(item.externalProductId)}
                          disabled={busy}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setSelectedIds(current => {
                              const next = new Set(current);
                              if (checked) next.add(item.externalProductId);
                              else next.delete(item.externalProductId);
                              return next;
                            });
                          }}
                        />
                      </td>
                      <th scope="row" className="py-2 pr-3 font-medium text-[#172a21]">{item.name}<span className="block text-xs font-normal text-[#52635b]">{item.category}</span>
                        <CjFulfilmentCheck productId={item.externalProductId} market={market} />
                      </th>
                      <td className="py-2 pr-3">{item.originalUnitCost === null ? "No price" : `USD ${item.originalUnitCost.toFixed(2)}`}</td>
                      <td className="py-2 pr-3">{money(item.unitCost, item.currency)}</td>
                      <td className="py-2 pr-3">{item.listedCount === null ? "Not stated" : item.listedCount.toLocaleString("en-GB")}</td>
                      <td className="py-2 pr-3">{stockText(item)}</td>
                      <td className="py-2">{item.leadTimeDays === null ? "Not stated" : `${item.leadTimeDays} days`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {preview.skipped.length > 0 && <p className="mt-2 text-xs text-[#52635b]">{preview.skipped.length} product(s) were left out because CJ did not send a name, id or price.</p>}
              <p className="mt-2 text-xs text-[#52635b]">&quot;Listed by sellers&quot; is how many times sellers have listed the product on CJ. It hints at popularity but is not a sales figure.</p>
              <p className="mt-2 text-xs text-[#52635b]">The cost excludes shipping, tax and fees. Add those on Cost and profit before deciding a customer price.</p>
            </div>
          )}
        </div>

        <SourceCardList title="Where products come from" intro="Each source needs its own account or key, and its own terms checked first." cards={SOURCE_CARDS} />
        <SourceCardList title="Where products could be sold later" intro="Selling channels are not built. This is what the official sites say today (checked 4 December 2026)." cards={CHANNEL_CARDS} />
      </section>
    </main>
  );
}
