"use client";

import { useState } from "react";

import { parseCostSettings, type CostSettings } from "@/lib/discovery/cost-settings";
import { saveCostSettings } from "@/lib/discovery/cost-settings-storage";

const MARKETS = [
  { code: "GB" as const, name: "United Kingdom", symbol: "£", rateHint: "pounds per US dollar, for example 0.77" },
  { code: "NG" as const, name: "Nigeria", symbol: "₦", rateHint: "naira per US dollar, for example 1500" },
];

type Draft = Record<"GB" | "NG", Record<"priceMultiplier" | "shippingPerOrder" | "fulfilmentPerOrder" | "paymentFeePercent" | "paymentFixedFee" | "usdRate" | "vatPercent" | "returnsPercent" | "platformFeePercent" | "adCostPerOrder" | "tiktokMarkup", string>>;

function toDraft(settings: CostSettings): Draft {
  const make = (code: "GB" | "NG") => {
    const row = settings[code];
    return {
      priceMultiplier: row ? String(row.priceMultiplier) : "",
      shippingPerOrder: row ? String(row.shippingPerOrder) : "",
      fulfilmentPerOrder: row ? String(row.fulfilmentPerOrder) : "",
      paymentFeePercent: row ? String(row.paymentFeePercent) : "",
      paymentFixedFee: row ? String(row.paymentFixedFee) : "",
      usdRate: row?.usdRate ? String(row.usdRate) : "",
      vatPercent: row?.vatPercent ? String(row.vatPercent) : "",
      returnsPercent: row?.returnsPercent ? String(row.returnsPercent) : "",
      platformFeePercent: row?.platformFeePercent ? String(row.platformFeePercent) : "",
      adCostPerOrder: row?.adCostPerOrder ? String(row.adCostPerOrder) : "",
      tiktokMarkup: row?.tiktokMarkup && row.tiktokMarkup !== 1.25 ? String(row.tiktokMarkup) : "",
    };
  };
  return { GB: make("GB"), NG: make("NG") };
}

const field = "mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-[#9eafa3] bg-white px-3 py-2 text-base text-[#172a21] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#215241]";

/**
 * The owner's cost assumptions per market. Saved in this browser only (no server or
 * database change); the ranking page sends them with each request so margin can be
 * estimated. A market left completely blank stays "margin not scored".
 */
export default function CostSettingsPanel({ saved, onSave }: { saved: CostSettings; onSave: (settings: CostSettings) => void }) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(saved));
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");

  function set(code: "GB" | "NG", key: keyof Draft["GB"], value: string) {
    setDraft((current) => ({ ...current, [code]: { ...current[code], [key]: value } }));
    setMessage("");
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const candidate: Record<string, unknown> = {};
    for (const market of MARKETS) {
      const row = draft[market.code];
      if (Object.values(row).every((value) => value.trim() === "")) continue; // untouched market stays unset
      candidate[market.code] = { ...row, usdRate: row.usdRate.trim() === "" ? null : row.usdRate, vatPercent: row.vatPercent.trim() === "" ? 0 : row.vatPercent, returnsPercent: row.returnsPercent.trim() === "" ? 0 : row.returnsPercent, platformFeePercent: row.platformFeePercent.trim() === "" ? 0 : row.platformFeePercent, adCostPerOrder: row.adCostPerOrder.trim() === "" ? 0 : row.adCostPerOrder, tiktokMarkup: row.tiktokMarkup.trim() === "" ? 1.25 : row.tiktokMarkup };
    }
    const parsed = parseCostSettings(candidate);
    if (!parsed.ok) {
      setProblem(parsed.error);
      setMessage("");
      return;
    }
    setProblem("");
    const stored = saveCostSettings(parsed.settings);
    onSave(parsed.settings);
    setMessage(stored ? "Saved in this browser. The ranking has been recalculated." : "Applied now, but this browser would not keep it. You will need to enter it again next time.");
  }

  return (
    <details className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <summary className="cursor-pointer text-base font-semibold">Cost settings (for the margin score)</summary>
      <form onSubmit={submit} noValidate className="mt-4 space-y-5">
        <p className="max-w-3xl text-sm leading-6 text-[#52635b]">
          Candidates have no customer price until you approve them, so the margin uses your planned price (supplier cost times a number you choose) minus supplier cost, shipping, packing and the payment fee. Returns, platform fee and advertising are counted only if you fill them in. VAT is counted once you enter a rate. Customs duty is never included, so treat it as a best case. These settings stay in this browser; nothing is saved on the server.
        </p>
        {MARKETS.map((market) => (
          <fieldset key={market.code} className="rounded-xl border border-gray-200 p-4">
            <legend className="px-2 text-sm font-semibold">{market.name} ({market.code})</legend>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {([
                ["priceMultiplier", "Planned price as a multiple of supplier cost", "for example 2.5"],
                ["shippingPerOrder", `Shipping you pay per order (${market.symbol})`, "0 if the customer pays"],
                ["fulfilmentPerOrder", `Packing per order (${market.symbol})`, "0 if CJ includes it"],
                ["paymentFeePercent", "Payment fee (%)", "from your provider's pricing page"],
                ["paymentFixedFee", `Payment flat fee per order (${market.symbol})`, "from your provider's pricing page"],
                ["usdRate", "Exchange rate saved for CJ searches", market.rateHint],
                ["vatPercent", "VAT or sales tax in your price (%)", "leave empty until your accountant confirms it"],
                ["returnsPercent", "Returns and refunds allowance (%)", "share of the price lost to returns, for example 5"],
                ["platformFeePercent", "Selling platform fee (%)", "0 for your own store; marketplace fee otherwise"],
                ["adCostPerOrder", `Advertising per sale (${market.symbol})`, "what you spend on ads for each sale"],
                ["tiktokMarkup", "TikTok rule markup (posted price times)", "empty means 1.25"],
              ] as const).map(([key, label, hint]) => (
                <div key={key}>
                  <label htmlFor={`cost-${market.code}-${key}`} className="block text-sm font-semibold">{label}</label>
                  <input id={`cost-${market.code}-${key}`} className={field} inputMode="decimal" autoComplete="off" value={draft[market.code][key]} onChange={(event) => set(market.code, key, event.target.value)} />
                  <p className="mt-1 text-xs text-[#52635b]">{hint}</p>
                </div>
              ))}
            </div>
          </fieldset>
        ))}
        {problem && <p role="alert" className="text-sm font-medium text-red-800">{problem}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="inline-flex min-h-11 items-center rounded-lg bg-[#17251e] px-4 text-sm font-semibold text-white hover:bg-[#215241] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#215241]">
            Save and recalculate
          </button>
          <p role="status" className="text-sm text-[#215241]">{message}</p>
        </div>
      </form>
    </details>
  );
}
