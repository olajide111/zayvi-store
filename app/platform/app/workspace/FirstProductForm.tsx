"use client";

import { useActionState } from "react";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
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
          <label htmlFor="first-product-market">Selling market and currency</label>
          <select id="first-product-market" name="market" required defaultValue={market}>
            <option value="" disabled>Choose a market</option>
            {Object.values(INITIAL_MARKETS).map(market => (
              <option key={market.countryCode} value={market.countryCode}>{market.name} ({market.currency})</option>
            ))}
          </select>
          <label htmlFor="first-product-price">Price in the selected currency</label>
          <input id="first-product-price" name="price" type="number" min="0.01" max="99999999.99" step="0.01"
            inputMode="decimal" required defaultValue={state.values?.price} />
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
