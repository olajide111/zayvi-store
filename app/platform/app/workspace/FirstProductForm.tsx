"use client";

import { useActionState, useState } from "react";
import { ChevronDown } from "lucide-react";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { isDiscoveryMarket } from "@/lib/discovery/types";
import { BUSINESS_TYPES } from "@/lib/theme-studio";
import { detectSupplierPlatform, merchantFulfilmentOptions, merchantSalesChannels, supplierPlatforms } from "@/lib/merchant-first-product";
import { useMatchingStoreBrief } from "../onboarding/StoreSetupGuide";
import FirstProductDraft from "./FirstProductDraft";
import DraftProfitEstimate from "./DraftProfitEstimate";
import { addCatalogueProduct, saveFirstProduct } from "./actions";
import styles from "../../platform.module.css";
import workspace from "./workspace.module.css";

export default function FirstProductForm({ storeName, requestId, inCatalogue = false, categories = [], preferredMarket, preferredFulfilment, ukOnly = false, showSalesChannel = false }: {
  storeName: string; requestId?: string; inCatalogue?: boolean; categories?: string[];
  preferredMarket?: keyof typeof INITIAL_MARKETS; preferredFulfilment?: keyof typeof merchantFulfilmentOptions;
  ukOnly?: boolean; showSalesChannel?: boolean;
}) {
  const [priceMessage, setPriceMessage] = useState("");
  const [supplierLink, setSupplierLink] = useState<string>();
  const { persisted, draft } = useMatchingStoreBrief(storeName);
  const [state, submit, pending] = useActionState(inCatalogue ? addCatalogueProduct.bind(null, requestId ?? null) : saveFirstProduct, {});
  const values = state.values ?? draft;
  const market = ukOnly ? "GB" : state.values?.market ?? preferredMarket ?? draft?.market ?? "";
  const formKey = state.values ? JSON.stringify(state.values) : persisted === undefined ? "loading" : "ready";
  const [editedPricing, setEditedPricing] = useState<{
    formKey: string;
    market: string;
    price: string;
    itemCost: string;
    shipping: string;
  }>();
  const pricing = editedPricing?.formKey === formKey ? editedPricing : {
    formKey,
    market,
    price: state.values?.price ?? "",
    itemCost: state.values?.supplier?.itemCost ?? "",
    shipping: state.values?.supplier?.shipping ?? "",
  };

  if (state.savedProduct) {
    return (
      <>
        <h2 id="first-product-heading">Your first product</h2>
        <FirstProductDraft product={state.savedProduct} />
      </>
    );
  }

  return (
    <>
      <h2 id="first-product-heading">{requestId ? "Add a product" : "Add your first product"}</h2>
      {inCatalogue && <p>Enter the product details and pricing, then save a draft to review in Buyer Preview.</p>}
      <form action={submit} aria-busy={pending} className={workspace.productForm}>
        {state.error && <p className={styles.onboardingFeedback} role="alert">{state.error}</p>}
        <fieldset key={formKey} disabled={persisted === undefined || pending}>
          <section className={workspace.draftSection} aria-labelledby={`draft-section-0`}>
            <h3 id={`draft-section-0`}>Product details</h3>
            <div className={workspace.draftFields}>
              <div className={workspace.draftField}>
                <label htmlFor="first-product-name">Product name</label>
                <input id="first-product-name" name="name" required maxLength={120} defaultValue={state.values?.name} />
              </div>
              <div className={workspace.draftField}>
                <label htmlFor="first-product-brand">Brand name (optional)</label>
                <input id="first-product-brand" name="brand" maxLength={80} defaultValue={state.values?.brand} />
              </div>
              <div className={workspace.draftField}>
                <label htmlFor="first-product-industry">Business category</label>
                <select id="first-product-industry" name="industry" required defaultValue={values?.industry ?? ""}>
                <option value="" disabled>Choose a category</option>
                {BUSINESS_TYPES.map(type => <option key={type}>{type}</option>)}
                </select>
              </div>
              <div className={workspace.draftField}>
                <label htmlFor="first-product-category">Storefront category (optional)</label>
                <input id="first-product-category" name="category" list={categories.length ? "storefront-categories" : undefined} maxLength={64}
                defaultValue={state.values?.category} placeholder="e.g. Men’s shoes" aria-describedby="storefront-category-help" />
                {categories.length > 0 && <datalist id="storefront-categories">{categories.map(category => <option key={category} value={category} />)}</datalist>}
                <p id="storefront-category-help">Type a new category or reuse one from your store.</p>
              </div>
            </div>
          </section>
          <section className={workspace.draftSection} aria-labelledby={`draft-section-1`}>
            <h3 id={`draft-section-1`}>Pricing and fulfilment</h3>
            <div className={`${workspace.draftFields} ${workspace.draftPricing}`}>
              <div className={workspace.draftField}>
                <label htmlFor="first-product-market">Selling market</label>
                <select id="first-product-market" name="market" required value={pricing.market} onChange={event => {
                  setEditedPricing(pricing.market
                    ? { formKey, market: event.target.value, price: "", itemCost: "", shipping: "" }
                    : { ...pricing, market: event.target.value });
                  setPriceMessage("");
                }}>
                <option value="" disabled>Choose a market</option>
                {Object.values(INITIAL_MARKETS).filter(market => !ukOnly || market.countryCode === "GB").map(market => (
                <option key={market.countryCode} value={market.countryCode}>{market.name} ({market.currency})</option>
                ))}
                </select>
              </div>
              <div className={workspace.draftField}>
                <label htmlFor="first-product-price">Selling price{isDiscoveryMarket(pricing.market) ? ` (${INITIAL_MARKETS[pricing.market].currency})` : ""}</label>
                <input id="first-product-price" name="price" type="number" min="0.01" max="99999999.99" step="0.01"
                inputMode="decimal" required value={pricing.price}
                onChange={event => setEditedPricing({ ...pricing, price: event.target.value })} />
              </div>
              <div className={workspace.draftField}>
                <label htmlFor="first-product-fulfilment">Who fulfils orders?</label>
                <select id="first-product-fulfilment" name="fulfilment" required defaultValue={state.values?.fulfilment ?? preferredFulfilment ?? values?.fulfilment ?? ""}>
                <option value="" disabled>Choose a fulfilment method</option>
                {Object.entries(merchantFulfilmentOptions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </div>
            </div>
          </section>
          {showSalesChannel && (
            <section className={workspace.draftSection} aria-labelledby="draft-sales-channel-heading">
              <h3 id="draft-sales-channel-heading">Sales channel</h3>
              <div className={workspace.draftField}>
                <label htmlFor="first-product-sales-channel">Where to sell</label>
                <select id="first-product-sales-channel" name="salesChannel" defaultValue={state.values?.salesChannel || "storefront"} aria-describedby="draft-sales-channel-help">
                  {Object.entries(merchantSalesChannels).map(([channel, label]) => <option key={channel} value={channel}>{label}</option>)}
                </select>
                <p id="draft-sales-channel-help">Zayvi reviews Marketplace listings before they go live.</p>
              </div>
            </section>
          )}
          <section className={workspace.draftSection} aria-labelledby={`draft-section-2`}>
            <h3 id={`draft-section-2`}>Description</h3>
            <div className={workspace.draftFields}>
              <div className={workspace.draftWideField}>
                <label htmlFor="first-product-description">Product description (optional)</label>
                <p id="first-product-description-help">Describe what it is, who it’s for, and any details shoppers need, such as material, dimensions or what’s included.</p>
                <textarea id="first-product-description" name="description" maxLength={1000} rows={4}
                aria-describedby="first-product-description-help"
                defaultValue={state.values?.description} />
              </div>
              <div className={workspace.draftWideField}>
                <label htmlFor="first-product-video">Product video link (optional)</label>
                <input id="first-product-video" name="videoUrl" type="url" maxLength={500} placeholder="Public TikTok, Instagram or YouTube link" defaultValue={state.values?.videoUrl} />
              </div>
            </div>
          </section>
          <details id="source-by-link" className={workspace.draftSupplier}
            open={preferredFulfilment === "supplier_fulfilled" || Object.values(state.values?.supplier ?? {}).some(Boolean) || undefined}>
            <summary><span>Source by Link <small>Optional</small></span><ChevronDown size={17} aria-hidden /></summary>
            <p>Save a supplier link and costs in your selling currency. You can also use the link to restock.</p>
            <div className={workspace.draftFields}>
              <div className={workspace.draftWideField}>
                <label htmlFor="draft-supplier-url">Supplier product link</label>
                <input id="draft-supplier-url" name="supplierUrl" type="url" maxLength={500} placeholder="https://…" defaultValue={state.values?.supplier?.url} onChange={event => setSupplierLink(event.target.value)} />
              </div>
              <div className={workspace.draftField}>
                <label htmlFor="draft-supplier-platform">Source platform</label>
                <select id="draft-supplier-platform" name="supplierPlatform" defaultValue={state.values?.supplier?.platform ?? ""}>
                  <option value="">From the link · {supplierPlatforms[detectSupplierPlatform(supplierLink ?? state.values?.supplier?.url ?? "")]}</option>
                  {Object.entries(supplierPlatforms).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </div>
              <div className={workspace.draftField}>
                <label htmlFor="draft-supplier-company">Supplier or seller</label>
                <input id="draft-supplier-company" name="supplierCompany" maxLength={120} placeholder="Seller name, if known" defaultValue={state.values?.supplier?.company} />
              </div>
              <div className={workspace.draftWideField}>
                <label htmlFor="draft-supplier-variant">Exact variant or supplier SKU</label>
                <input id="draft-supplier-variant" name="supplierVariant" maxLength={120} defaultValue={state.values?.supplier?.variant} />
              </div>
              <div className={workspace.draftField}>
                <label htmlFor="draft-supplier-cost">Supplier item cost</label>
                <input id="draft-supplier-cost" name="supplierItemCost" type="number" inputMode="decimal" min="0" max="99999999.99" step="0.01"
                  value={pricing.itemCost} onChange={event => setEditedPricing({ ...pricing, itemCost: event.target.value })} />
              </div>
              <div className={workspace.draftField}>
                <label htmlFor="draft-supplier-shipping">Shipping per unit</label>
                <input id="draft-supplier-shipping" name="supplierShipping" type="number" inputMode="decimal" min="0" max="99999999.99" step="0.01"
                  value={pricing.shipping} onChange={event => setEditedPricing({ ...pricing, shipping: event.target.value })} />
              </div>
            </div>
            <div className={workspace.draftPriceAction}>
              <div className={workspace.draftField}>
                <label htmlFor="draft-supplier-markup">Markup per unit</label>
                <input key={pricing.market} id="draft-supplier-markup" type="number" inputMode="decimal" min="0" max="99999999.99" step="0.01" />
              </div>
              <button type="button" className={workspace.secondaryButton} onClick={event => {
                const form = event.currentTarget.form;
                const item = form?.querySelector<HTMLInputElement>("#draft-supplier-cost");
                const shipping = form?.querySelector<HTMLInputElement>("#draft-supplier-shipping");
                const markup = form?.querySelector<HTMLInputElement>("#draft-supplier-markup");
                if (!pricing.market) {
                  setPriceMessage("Choose a selling market first.");
                  return;
                }
                if (!item?.value || !markup?.value || ![item, shipping, markup].every(input => input?.checkValidity())) {
                  setPriceMessage("Enter a valid item cost and amount to add.");
                  return;
                }
                const total = [item, shipping, markup].reduce((sum, input) => sum + Math.round(Number(input?.value ?? "") * 100), 0);
                if (total < 1 || total > 9_999_999_999) {
                  setPriceMessage("The resulting selling price is outside the allowed range.");
                  return;
                }
                const price = (total / 100).toFixed(2);
                setEditedPricing({ ...pricing, price });
                setPriceMessage(`Selling price set to ${price} in the selected market’s currency.`);
              }}>Set selling price</button>
            </div>
            <p role="status" className={workspace.draftPriceMessage}>{priceMessage}</p>
            {isDiscoveryMarket(pricing.market) && (
              <DraftProfitEstimate key={pricing.market} market={pricing.market} price={pricing.price}
                itemCost={pricing.itemCost} shipping={pricing.shipping}
                onApply={price => {
                  setEditedPricing({ ...pricing, price });
                  setPriceMessage(`Selling price set to ${price} in the selected market’s currency.`);
                }} />
            )}
          </details>
          <button type="submit" className={workspace.primaryButton}>{pending ? "Saving product…" : "Save product draft"}</button>
        </fieldset>
      </form>
    </>
  );
}
