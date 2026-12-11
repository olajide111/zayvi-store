"use client";

import { useActionState, useState } from "react";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import ProfitSummary from "@/components/admin/ProfitSummary";
import { EMPTY_MARKET_COST_SETTINGS, parseCostSettings } from "@/lib/discovery/cost-settings";
import { priceBreakdown, priceForMargin, pricingInputsFor } from "@/lib/discovery/pricing";
import { isDiscoveryMarket, type DiscoveryMarket } from "@/lib/discovery/types";
import { BUSINESS_TYPES } from "@/lib/theme-studio";
import { merchantFulfilmentOptions } from "@/lib/merchant-first-product";
import { useMatchingStoreBrief } from "../onboarding/StoreSetupGuide";
import FirstProductDraft from "./FirstProductDraft";
import { addCatalogueProduct, saveFirstProduct } from "./actions";
import styles from "../../platform.module.css";

export default function FirstProductForm({ storeName, requestId, inCatalogue = false, categories = [], preferredMarket }: {
  storeName: string; requestId?: string; inCatalogue?: boolean; categories?: string[]; preferredMarket?: keyof typeof INITIAL_MARKETS;
}) {
  const { persisted, draft } = useMatchingStoreBrief(storeName);
  const [state, submit, pending] = useActionState(inCatalogue ? addCatalogueProduct.bind(null, requestId ?? null) : saveFirstProduct, {});
  const values = state.values ?? draft;
  const market = state.values?.market ?? preferredMarket ?? draft?.market ?? "";
  const formKey = state.values ? JSON.stringify(state.values) : persisted === undefined ? "loading" : "ready";

  if (state.savedProduct) {
    return (
      <>
        <h2 id="first-product-heading">Your first product</h2>
        <FirstProductDraft product={state.savedProduct} storeName={storeName} />
      </>
    );
  }

  return (
    <>
      <h2 id="first-product-heading">{requestId ? "Add a product" : "Add your first product"}</h2>
      <form action={submit} aria-busy={pending}>
        {state.error && <p className={styles.onboardingFeedback} role="alert">{state.error}</p>}
        <fieldset key={formKey} disabled={persisted === undefined || pending}>
          <label htmlFor="first-product-name">Product name</label>
          <input id="first-product-name" name="name" required maxLength={120} defaultValue={state.values?.name} />
          <label htmlFor="first-product-industry">Business category</label>
          <select id="first-product-industry" name="industry" required defaultValue={values?.industry ?? ""}>
            <option value="" disabled>Choose a category</option>
            {BUSINESS_TYPES.map(type => <option key={type}>{type}</option>)}
          </select>
          <label htmlFor="first-product-category">Storefront category (optional)</label>
          <input id="first-product-category" name="category" list={categories.length ? "storefront-categories" : undefined} maxLength={64}
            defaultValue={state.values?.category} placeholder="e.g. Men’s shoes" aria-describedby="storefront-category-help" />
          {categories.length > 0 && <datalist id="storefront-categories">{categories.map(category => <option key={category} value={category} />)}</datalist>}
          <p id="storefront-category-help">Type a new category or reuse one from your store.</p>
          <ProductMarketPricing initialMarket={market} initialPrice={state.values?.price ?? ""} />
          <label htmlFor="first-product-fulfilment">Who fulfils orders?</label>
          <select id="first-product-fulfilment" name="fulfilment" required defaultValue={values?.fulfilment ?? ""}>
            <option value="" disabled>Choose a fulfilment method</option>
            {Object.entries(merchantFulfilmentOptions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <label htmlFor="first-product-description">Description (optional)</label>
          <p id="first-product-description-help">Describe what it is, who it’s for, and any details shoppers need, such as material, dimensions or what’s included.</p>
          <textarea id="first-product-description" name="description" maxLength={1000} rows={4}
            aria-describedby="first-product-description-help"
            defaultValue={state.values?.description} />
          <button type="submit" className={styles.primary}>{pending ? "Saving product…" : "Save product draft"}</button>
        </fieldset>
      </form>
    </>
  );
}

const estimateFields = [
  ["shippingPerOrder", "Shipping you pay"],
  ["fulfilmentPerOrder", "Packing cost"],
  ["paymentFixedFee", "Fixed payment fee"],
  ["paymentFeePercent", "Payment fee (%)"],
  ["vatPercent", "VAT included in price (%)"],
  ["returnsPercent", "Returns allowance (%)"],
  ["platformFeePercent", "Platform fee (%)"],
  ["adCostPerOrder", "Advertising per sale"],
] as const;
type EstimateField = (typeof estimateFields)[number][0];
const maxDraftPrice = 99_999_999.99;

function ProductMarketPricing({ initialMarket, initialPrice }: { initialMarket: string; initialPrice: string }) {
  const [market, setMarket] = useState(initialMarket);
  return (
    <>
      <label htmlFor="first-product-market">Selling market and currency</label>
      <select id="first-product-market" name="market" required value={market} onChange={event => setMarket(event.target.value)}>
        <option value="" disabled>Choose a market</option>
        {Object.values(INITIAL_MARKETS).map(option => (
          <option key={option.countryCode} value={option.countryCode}>{option.name} ({option.currency})</option>
        ))}
      </select>
      <ProductPrice key={market} market={isDiscoveryMarket(market) ? market : null}
        initialPrice={market === initialMarket ? initialPrice : ""} />
    </>
  );
}

function ProductPrice({ market, initialPrice }: { market: DiscoveryMarket | null; initialPrice: string }) {
  const [price, setPrice] = useState(initialPrice);
  const [unitCost, setUnitCost] = useState("");
  const [targetMargin, setTargetMargin] = useState("");
  const [assumptions, setAssumptions] = useState<Partial<Record<EstimateField, string>>>({});
  const info = market ? INITIAL_MARKETS[market] : null;
  const rawSettings = {
    ...EMPTY_MARKET_COST_SETTINGS,
    priceMultiplier: 1,
    ...Object.fromEntries(estimateFields.map(([name]) => [name, assumptions[name]?.trim() || 0])),
  };
  const parsed = market ? parseCostSettings({ [market]: rawSettings }) : null;
  const settings = parsed?.ok && market ? parsed.settings[market] : undefined;
  const cost = Number(unitCost);
  const validCost = unitCost.trim() !== "" && Number.isFinite(cost) && cost >= 0 && cost <= maxDraftPrice;
  const enteredPrice = Number(price);
  const inputs = settings && info && validCost ? pricingInputsFor(settings, cost, info.currency) : null;
  const breakdown = inputs && enteredPrice > 0 && enteredPrice <= maxDraftPrice ? priceBreakdown(inputs, enteredPrice) : null;
  const validTarget = targetMargin.trim() !== "" && Number.isFinite(Number(targetMargin)) && Number(targetMargin) >= 0;
  const suggestion = inputs && validTarget ? priceForMargin(inputs, Number(targetMargin)) : null;
  const usableSuggestion = suggestion !== null && suggestion > 0 && suggestion <= maxDraftPrice;

  return (
    <>
      <label htmlFor="first-product-price">Price in the selected currency</label>
      <input id="first-product-price" name="price" type="number" min="0.01" max={maxDraftPrice} step="0.01"
        inputMode="decimal" required value={price} onChange={event => setPrice(event.target.value)} />
      {info && (
        <details>
          <summary>Estimate profit and set a price</summary>
          <p>Enter your costs in {info.currency}. Blank allowances count as zero. Estimates apply only to this draft form.</p>
          <label>
            Unit cost ({info.currency})
            <input inputMode="decimal" value={unitCost} onChange={event => setUnitCost(event.target.value)} />
          </label>
          {unitCost.trim() !== "" && !validCost && <p role="alert">Enter a valid non-negative unit cost.</p>}
          {estimateFields.map(([name, label]) => (
            <label key={name}>
              {label}
              <input inputMode="decimal" value={assumptions[name] ?? ""}
                onChange={event => setAssumptions(previous => ({ ...previous, [name]: event.target.value }))} />
            </label>
          ))}
          {parsed && !parsed.ok && <p role="alert">{parsed.error}</p>}
          <label>
            Target profit margin (%)
            <input inputMode="decimal" value={targetMargin} onChange={event => setTargetMargin(event.target.value)} />
          </label>
          {usableSuggestion && (
            <button type="button" className={styles.textLink} onClick={() => setPrice(String(suggestion))}>
              Use {new Intl.NumberFormat(info.locale, { style: "currency", currency: info.currency }).format(suggestion)}
            </button>
          )}
          {inputs && targetMargin.trim() !== "" && !usableSuggestion && (
            <p role="status">Enter a target margin that can be reached with these costs and fees.</p>
          )}
          {breakdown && <ProfitSummary breakdown={breakdown} currency={info.currency} settingsLine="Based on the costs entered above." />}
        </details>
      )}
    </>
  );
}
