"use client";

import { useEffect, useState } from "react";

import { CompetitorLine } from "@/components/admin/CompetitorLine";
import ProfitSummary from "@/components/admin/ProfitSummary";
import type { MarketCostSettings } from "@/lib/discovery/cost-settings";
import { priceBreakdown, priceForMargin, priceForProfit, pricingInputsFor } from "@/lib/discovery/pricing";

const COST_KEY = "zayvi.admin.productCost.v1";
const field = "mt-1 block min-h-11 w-full rounded-xl border border-gray-200 bg-white px-4 py-2 text-base outline-none focus:border-[#78927d]";

function readCosts(): Record<string, string> {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(COST_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function rememberCost(productId: string, value: string) {
  try {
    const all = readCosts();
    if (value.trim() === "") delete all[productId];
    else all[productId] = value;
    window.localStorage.setItem(COST_KEY, JSON.stringify(all));
  } catch {
    /* storage blocked: the cost simply is not remembered */
  }
}

/**
 * Under the price box of the product edit form: what you keep per sale at this price, and a way to
 * set the price from the profit or margin you want, or by comparing with a similar product elsewhere.
 * The supplier cost is typed here (products do not store it) and remembered in this browser per product.
 * Nothing here is saved to the catalogue except the price you save with the form itself.
 */
export default function ProductProfitPanel({
  productId,
  price,
  onPrice,
  settings,
  initialCost = "",
  initialCompetitor = "",
}: {
  productId: string | null;
  price: string;
  onPrice: (value: string) => void;
  settings: MarketCostSettings | undefined;
  initialCost?: string;
  initialCompetitor?: string;
}) {
  const [cost, setCost] = useState(initialCost);
  const [competitor, setCompetitor] = useState(initialCompetitor);
  const [profit, setProfit] = useState("");
  const [margin, setMargin] = useState("");

  useEffect(() => {
    if (productId) setCost(readCosts()[productId] ?? "");
  }, [productId]);

  if (!settings) {
    return (
      <p className="md:col-span-2 text-xs text-[#52635b]">
        Save Cost settings for the UK on the Discovery ranking page to see what you keep from each sale here.
      </p>
    );
  }

  const costNumber = cost.trim() === "" ? NaN : Number(cost);
  const priceNumber = price.trim() === "" ? NaN : Number(price);
  const inputs = Number.isFinite(costNumber) && costNumber > 0 ? pricingInputsFor(settings, costNumber, "GBP") : null;

  function setCostValue(value: string) {
    setCost(value);
    if (productId) rememberCost(productId, value);
  }
  function fromProfit(value: string) {
    setProfit(value);
    setMargin("");
    if (!inputs || value.trim() === "") return;
    const next = priceForProfit(inputs, Number(value));
    if (next !== null && next >= 0) onPrice(String(next));
  }
  function fromMargin(value: string) {
    setMargin(value);
    setProfit("");
    if (!inputs || value.trim() === "") return;
    const next = priceForMargin(inputs, Number(value));
    if (next !== null && next >= 0) onPrice(String(next));
  }

  return (
    <fieldset className="md:col-span-2 rounded-xl border border-[#dfe6e1] bg-[#fbfcfb] p-4">
      <legend className="px-2 text-sm font-semibold">What you keep per sale (UK)</legend>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="grid text-sm font-medium">
          Supplier cost per item (£)
          <input className={field} inputMode="decimal" value={cost} onChange={(event) => setCostValue(event.target.value)} placeholder="What CJ charges you, like 2.53" />
        </label>
        <label className="grid text-sm font-medium">
          Optional: price of a similar product elsewhere (£)
          <input className={field} inputMode="decimal" value={competitor} onChange={(event) => setCompetitor(event.target.value)} placeholder="Not saved" />
        </label>
        <label className="grid text-sm font-medium">
          Or: profit I want per sale (£)
          <input className={field} inputMode="decimal" value={profit} onChange={(event) => fromProfit(event.target.value)} disabled={!inputs} placeholder={inputs ? "Sets the price above" : "Enter the supplier cost first"} />
        </label>
        <label className="grid text-sm font-medium">
          Or: margin I want (% of the price)
          <input className={field} inputMode="decimal" value={margin} onChange={(event) => fromMargin(event.target.value)} disabled={!inputs} placeholder={inputs ? "Sets the price above" : "Enter the supplier cost first"} />
        </label>
      </div>
      {inputs ? (
        <>
          <ProfitSummary
            breakdown={Number.isFinite(priceNumber) && priceNumber >= 0 ? priceBreakdown(inputs, priceNumber) : null}
            currency="GBP"
            settingsLine={`Uses your Cost settings: shipping ${settings.shippingPerOrder}, packing ${settings.fulfilmentPerOrder}, payment fee ${settings.paymentFeePercent}% + ${settings.paymentFixedFee}${settings.vatPercent ? `, VAT ${settings.vatPercent}%` : ""}.`}
          />
          <CompetitorLine price={priceNumber} competitor={competitor.trim() === "" ? NaN : Number(competitor)} inputs={inputs} currency="GBP" />
        </>
      ) : (
        <p className="mt-3 text-sm text-[#52635b]">Enter what the supplier charges you per item to see your profit at this price.</p>
      )}
    </fieldset>
  );
}
