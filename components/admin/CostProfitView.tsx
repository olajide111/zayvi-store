"use client";

import { useState } from "react";
import { Calculator, Info } from "lucide-react";

import AdminPageHeading from "@/components/admin/AdminPageHeading";
import { MARKET_CURRENCY, type MarketCode } from "@/lib/cost/model";
import { PAYMENT_PROVIDER_TEMPLATES } from "@/lib/cost/payment-fees";
import {
  calculateProfit, PROFIT_PROVIDER_KEYS, rateSourceNote, templateRateFor, type ProfitInput,
} from "@/lib/cost/profit-calculator";
import { suggestPrice } from "@/lib/cost/price-suggestion";
import { COST_INPUT_TEMPLATE } from "@/lib/cost/template";

export const PRICE_NEEDED = "Price needed (Team One / owner)";
const MARKET_NAMES: Record<MarketCode, string> = { GB: "United Kingdom (GBP)", NG: "Nigeria (NGN)" };
const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#215241]";
const inputClass = `mt-1 block min-h-11 w-full rounded-xl border border-gray-400 bg-white px-3 text-sm ${focusRing}`;

export const EMPTY_PROFIT_INPUT: ProfitInput = {
  market: "GB", sellingPrice: "", supplierCost: "", deliveryCost: "", providerKey: PROFIT_PROVIDER_KEYS[0], feePercent: "", feeFixed: "",
};

function money(value: number, currency: "GBP" | "NGN") {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency, currencyDisplay: "code" }).format(value);
}

function Field({ id, label, hint, value, onChange }: { id: string; label: string; hint: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-[#172a21]">{label}</label>
      <input id={id} type="text" inputMode="decimal" autoComplete="off" value={value} aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value)} className={inputClass} />
      <p id={`${id}-hint`} className="mt-1 text-xs text-[#52635b]">{hint}</p>
    </div>
  );
}

export default function CostProfitView({ initial = EMPTY_PROFIT_INPUT }: { initial?: ProfitInput }) {
  const [input, setInput] = useState<ProfitInput>(initial);
  const set = (patch: Partial<ProfitInput>) => setInput((current) => ({ ...current, ...patch }));
  const result = calculateProfit(input);
  const [targetMargin, setTargetMargin] = useState("30");
  const [tiktokPosted, setTiktokPosted] = useState("");
  const suggestion = suggestPrice({
    supplierCost: input.supplierCost, deliveryCost: input.deliveryCost, feePercent: input.feePercent, feeFixed: input.feeFixed,
    targetMarginPercent: targetMargin, tiktokPostedPrice: tiktokPosted,
  });
  const currency = MARKET_CURRENCY[input.market] as "GBP" | "NGN";
  const rate = templateRateFor(input.providerKey, input.market);
  const typedRate = input.feePercent.trim() !== "" || input.feeFixed.trim() !== "";
  const template = COST_INPUT_TEMPLATE;
  const needed = (value: number | null | undefined, text: string) => (value === null || value === undefined ? PRICE_NEEDED : text);

  return (
    <main className="min-h-screen bg-[#f7f8f6] text-[#202923]">
      <AdminPageHeading
        section="Insights"
        title="Cost and profit"
        description="Work out what one sale earns after supplier, delivery and payment fees, and see which monthly running costs still have no price. Read-only: nothing you type here is saved or sent."
      />
      <div className="mx-auto max-w-[1500px] space-y-5 px-4 py-5 sm:px-7 lg:px-8">
        <section aria-labelledby="how-to-read" className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
          <h2 id="how-to-read" className="flex items-center gap-2 text-sm font-semibold text-blue-900">
            <Info className="h-4 w-4" aria-hidden="true" />How to read this
          </h2>
          <p className="mt-1 max-w-4xl text-sm leading-6 text-blue-900">
            Type a selling price and what the sale costs you. The screen shows the payment fee, your profit, your margin
            (profit as a share of the selling price) and the break-even price (the lowest price that does not lose money).
            Each market uses its own currency and the two are never added together. Fee rates are an Assumption: this
            page holds no real rates, so you type the ones from your provider. Real figures must be confirmed with the
            provider and an accountant.
          </p>
          <p className="mt-1 max-w-4xl text-sm leading-6 text-blue-900">
            VAT is not included. Whether and how VAT applies in the UK and Nigeria is an owner decision, so every result
            below is before VAT and before monthly running costs.
          </p>
        </section>

        <section aria-labelledby="calc-heading" className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
          <h2 id="calc-heading" className="flex items-center gap-2 text-base font-semibold">
            <Calculator className="h-4 w-4" aria-hidden="true" />Profit per sale
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="cost-market" className="block text-sm font-medium text-[#172a21]">Market</label>
              <select id="cost-market" value={input.market} onChange={(e) => set({ market: e.target.value as MarketCode })} className={inputClass}>
                <option value="GB">{MARKET_NAMES.GB}</option>
                <option value="NG">{MARKET_NAMES.NG}</option>
              </select>
              <p className="mt-1 text-xs text-[#52635b]">All amounts below are in {currency}.</p>
            </div>
            <div>
              <label htmlFor="cost-provider" className="block text-sm font-medium text-[#172a21]">Payment provider</label>
              <select id="cost-provider" value={input.providerKey} onChange={(e) => set({ providerKey: e.target.value })} className={inputClass}>
                {PROFIT_PROVIDER_KEYS.map((key) => <option key={key} value={key}>{PAYMENT_PROVIDER_TEMPLATES[key].label}</option>)}
              </select>
              <p className="mt-1 text-xs text-[#52635b]">Who takes the card payment.</p>
            </div>
            <Field id="cost-price" label={`Selling price (${currency})`} hint="What the customer pays, before VAT." value={input.sellingPrice} onChange={(v) => set({ sellingPrice: v })} />
            <Field id="cost-supplier" label={`Supplier cost (${currency})`} hint="What you pay the supplier for one item." value={input.supplierCost} onChange={(v) => set({ supplierCost: v })} />
            <Field id="cost-delivery" label={`Delivery cost (${currency})`} hint="What you pay for delivery of one order. Type 0 if none." value={input.deliveryCost} onChange={(v) => set({ deliveryCost: v })} />
          </div>

          <fieldset className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4">
            <legend className="px-1 text-sm font-semibold text-amber-900">Assumption: payment fee rate</legend>
            <p className="text-sm leading-6 text-amber-900">
              Assumption. {rateSourceNote(input.providerKey, input.market)} Provider: {PAYMENT_PROVIDER_TEMPLATES[input.providerKey].label}.
              Percentage in code: {needed(rate?.percent, `${rate?.percent}%`)}. Fixed fee in code: {needed(rate?.fixed, String(rate?.fixed))}.
              {" "}Confirm real figures with the provider and an accountant before relying on them.
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Field id="cost-fee-percent" label="Fee percentage (%)" hint="From the provider's pricing page, for example 2.5. Assumption until confirmed." value={input.feePercent} onChange={(v) => set({ feePercent: v })} />
              <Field id="cost-fee-fixed" label={`Fixed fee per payment (${currency})`} hint="From the provider's pricing page. Assumption until confirmed." value={input.feeFixed} onChange={(v) => set({ feeFixed: v })} />
            </div>
            {typedRate && <p className="mt-2 text-xs text-amber-900">Assumption typed by you on this screen. It is not saved.</p>}
          </fieldset>

          <div aria-live="polite" className="mt-5">
            {result.status === "invalid" && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <p className="font-semibold">Check these entries</p>
                <ul className="mt-1 list-disc pl-5">{result.errors.map((e) => <li key={e}>{e}</li>)}</ul>
              </div>
            )}
            {result.status === "empty" && (
              <p className="rounded-xl border border-dashed border-gray-300 p-5 text-sm text-[#52635b]">
                No result yet. Still needed from you: {result.missing.length ? result.missing.join(", ") : "selling price, supplier cost and delivery cost"}.
                Nothing is estimated for you.
              </p>
            )}
            {result.status === "ready" && result.profit !== null && result.fee !== null && result.breakEvenPrice !== null && (
              <div>
                {!result.feeRateComplete && (
                  <p role="alert" className="mb-3 rounded-xl border border-amber-400 bg-amber-50 p-4 text-sm text-amber-900">
                    The {result.missing.join(" and ")} {result.missing.length > 1 ? "are" : "is"} not entered, so the fee is counted as 0.
                    Profit is overstated until you enter the provider&apos;s real rate.
                  </p>
                )}
                <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-gray-200 p-4"><dt className="text-xs text-[#52635b]">Payment fee per sale</dt><dd className="mt-1 text-lg font-semibold">{money(result.fee, currency)}</dd></div>
                  <div className="rounded-xl border border-gray-200 p-4">
                    <dt className="text-xs text-[#52635b]">Profit per sale (before VAT)</dt>
                    <dd className="mt-1 text-lg font-semibold">{money(result.profit, currency)}{result.profit < 0 && <span className="block text-sm font-medium text-red-800">Loss: this sale loses money</span>}</dd>
                  </div>
                  <div className="rounded-xl border border-gray-200 p-4"><dt className="text-xs text-[#52635b]">Margin</dt><dd className="mt-1 text-lg font-semibold">{result.marginPercent === null ? "Not available" : `${result.marginPercent}%`}</dd></div>
                  <div className="rounded-xl border border-gray-200 p-4"><dt className="text-xs text-[#52635b]">Break-even price</dt><dd className="mt-1 text-lg font-semibold">{money(result.breakEvenPrice, currency)}</dd></div>
                </dl>
                <p className="mt-2 text-xs text-[#52635b]">{result.breakEvenNote}</p>
                <p className="mt-1 text-xs text-[#52635b]">VAT: not included (owner decision). Monthly running costs: not included, see the template below.</p>
              </div>
            )}
          </div>
        </section>

        <section aria-labelledby="suggest-heading" className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
          <h2 id="suggest-heading" className="text-base font-semibold">Suggest a selling price</h2>
          <p className="mt-1 max-w-3xl text-sm text-[#52635b]">
            Uses the supplier cost, delivery cost and payment fee typed above. Enter the margin you want and the price that reaches it
            appears. For a TikTok product, also enter the TikTok posted price: the rule is posted price x 1.25, and the supplier cost must be
            below the posted price. Nothing is saved.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field id="cost-target-margin" label="Target margin (%)" hint="Profit as a share of the selling price, for example 30." value={targetMargin} onChange={setTargetMargin} />
            <Field id="cost-tiktok-price" label={`TikTok posted price (${currency}), optional`} hint="Leave empty if the product is not from TikTok." value={tiktokPosted} onChange={setTiktokPosted} />
          </div>
          <div aria-live="polite" className="mt-4">
            {suggestion.status === "invalid" && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <ul className="list-disc pl-5">{suggestion.errors.map((e) => <li key={e}>{e}</li>)}</ul>
              </div>
            )}
            {suggestion.status === "empty" && (
              <p className="rounded-xl border border-dashed border-gray-300 p-5 text-sm text-[#52635b]">Still needed: {suggestion.missing.join(", ")}.</p>
            )}
            {suggestion.status === "ready" && suggestion.suggestedPrice !== null && (
              <dl className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-gray-200 p-4"><dt className="text-xs text-[#52635b]">Price for your target margin</dt><dd className="mt-1 text-lg font-semibold">{money(suggestion.suggestedPrice, currency)}</dd></div>
                {suggestion.tiktokPrice !== null && (
                  <div className="rounded-xl border border-gray-200 p-4"><dt className="text-xs text-[#52635b]">TikTok rule price (posted x 1.25)</dt><dd className="mt-1 text-lg font-semibold">{money(suggestion.tiktokPrice, currency)}</dd></div>
                )}
                {suggestion.tiktokMarginPercent !== null && (
                  <div className="rounded-xl border border-gray-200 p-4"><dt className="text-xs text-[#52635b]">Margin at the TikTok rule price</dt><dd className="mt-1 text-lg font-semibold">{suggestion.tiktokMarginPercent}%</dd></div>
                )}
              </dl>
            )}
            {suggestion.warnings.map((warning) => (
              <p key={warning} role="alert" className="mt-3 rounded-xl border border-amber-400 bg-amber-50 p-4 text-sm text-amber-900">{warning}</p>
            ))}
          </div>
        </section>

        <section aria-labelledby="template-heading" className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
          <h2 id="template-heading" className="text-base font-semibold">Monthly running costs</h2>
          <p className="mt-1 max-w-4xl text-sm leading-6 text-[#52635b]">
            These are the services the store needs each month. No real price is held in the code. Every line without a
            price says so, because a blank is not the same as free. Team One or the owner must supply each price from the
            provider&apos;s own pricing page or invoice.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="block w-full border-collapse text-left text-sm sm:table sm:min-w-[640px]">
              <caption className="sr-only">Monthly running cost template with the price still needed for each service</caption>
              <thead className="sr-only sm:not-sr-only">
                <tr className="border-b border-gray-200 text-xs text-[#52635b]">
                  <th scope="col" className="py-2 pr-3">Service</th>
                  <th scope="col" className="py-2 pr-3">Kind</th>
                  <th scope="col" className="py-2 pr-3">Billed in</th>
                  <th scope="col" className="py-2 pr-3">Applies to</th>
                  <th scope="col" className="py-2 pr-3">Monthly price</th>
                  <th scope="col" className="py-2">Price per extra unit</th>
                </tr>
              </thead>
              <tbody className="block sm:table-row-group">
                {template.services.map((s) => (
                  <tr key={s.id} className="mb-3 block rounded-lg border border-gray-200 p-3 sm:mb-0 sm:table-row sm:rounded-none sm:border-0 sm:border-b sm:border-gray-100 sm:p-0 align-top">
                    <th scope="row" className="block pb-2 font-medium sm:table-cell sm:py-2 sm:pr-3">{s.label}</th>
                    <td className="flex justify-between gap-4 py-1 text-right before:text-left before:font-medium before:text-[#52635b] before:content-[attr(data-label)] sm:table-cell sm:py-2 sm:text-left sm:before:hidden sm:pr-3" data-label="Kind">{s.category.replaceAll("_", " ")}</td>
                    <td className="flex justify-between gap-4 py-1 text-right before:text-left before:font-medium before:text-[#52635b] before:content-[attr(data-label)] sm:table-cell sm:py-2 sm:text-left sm:before:hidden sm:pr-3" data-label="Billed in">{s.billingCurrency}</td>
                    <td className="flex justify-between gap-4 py-1 text-right before:text-left before:font-medium before:text-[#52635b] before:content-[attr(data-label)] sm:table-cell sm:py-2 sm:text-left sm:before:hidden sm:pr-3" data-label="Applies to">{s.scope === "shared" ? "Both markets (shared)" : MARKET_NAMES[s.scope]}</td>
                    <td className="flex justify-between gap-4 py-1 text-right before:text-left before:font-medium before:text-[#52635b] before:content-[attr(data-label)] sm:table-cell sm:py-2 sm:text-left sm:before:hidden sm:pr-3" data-label="Monthly price">{needed(s.fixedMonthly, String(s.fixedMonthly))}</td>
                    <td className="flex justify-between gap-4 py-1 text-right before:text-left before:font-medium before:text-[#52635b] before:content-[attr(data-label)] sm:table-cell sm:py-2 sm:text-left sm:before:hidden" data-label="Price per extra unit">{s.unitLabel ? `${needed(s.unitPrice, String(s.unitPrice))} per ${s.unitLabel.replace(/s$/, "")}` : "Not used"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="mt-4 text-sm font-semibold">Exchange rates and sales assumptions</h3>
          <ul className="mt-1 list-disc pl-5 text-sm leading-6">
            <li>GBP per 1 USD: {needed(template.gbpPerUsd, String(template.gbpPerUsd))}</li>
            <li>NGN per 1 GBP: {needed(template.ngnPerGbp, String(template.ngnPerGbp))}</li>
            <li>Total monthly budget (GBP): {needed(template.totalMonthlyBudgetGbp, String(template.totalMonthlyBudgetGbp))}</li>
            {(["GB", "NG"] as const).map((m) => (
              <li key={m}>{MARKET_NAMES[m]}: orders per month {needed(template.markets[m].ordersPerMonth, String(template.markets[m].ordersPerMonth))}; average order value {needed(template.markets[m].averageOrderValue, String(template.markets[m].averageOrderValue))}</li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
