"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { merchantSalesChannels, supplierPlatforms, type MerchantSalesChannel, type MerchantSupplierSource } from "@/lib/merchant-first-product";
import { mergeMerchantVariantCsv } from "@/lib/merchant-variant-import";
import ImportVariantCsv from "./ImportVariantCsv";
import type { PreviewVariantStockTotals } from "@/lib/merchant-preview-stock";
import { maxMerchantVariants, maxMerchantVariantStock, parseMerchantVariants, type MerchantVariant } from "@/lib/merchant-variants";
import { saveCatalogueDescription } from "../actions";
import { checkExpiredPreviewHold } from "./stock-actions";
import styles from "../../../platform.module.css";
import workspace from "../workspace.module.css";

export default function DescriptionForm({ id, market, description, category, supplier, videoUrl, brand, salesChannel = "storefront", variants = [], previewStockTotals }: {
  id: string;
  market: string;
  description: string;
  category?: string;
  supplier?: MerchantSupplierSource;
  videoUrl?: string;
  brand?: string;
  salesChannel?: MerchantSalesChannel;
  variants?: MerchantVariant[];
  previewStockTotals?: Record<string, PreviewVariantStockTotals>;
}) {
  const router = useRouter();
  const [refreshingStock, refreshStock] = useTransition();
  const [checkingHold, checkHold] = useTransition();
  const [holdFeedback, setHoldFeedback] = useState("");
  const [state, submit, pending] = useActionState(saveCatalogueDescription.bind(null, id), {});
  const [categoryValue, setCategoryValue] = useState(category ?? "");
  const [brandValue, setBrandValue] = useState(brand ?? "");
  const [videoValue, setVideoValue] = useState(videoUrl ?? "");
  const [rows, setRows] = useState(() => variants.map((row, index) => ({ ...row, stock: String(row.stock), price: row.price ?? "", sizeNote: row.sizeNote ?? "", key: index })));
  const nextRowKey = useRef(variants.length);
  const [descriptionValue, setDescriptionValue] = useState(description);
  const [source, setSource] = useState({
    supplierUrl: supplier?.url ?? "",
    supplierCompany: supplier?.company ?? "",
    supplierPlatform: supplier?.platform ?? "",
    supplierVariant: supplier?.variant ?? "",
    supplierItemCost: supplier?.itemCost ?? "",
    supplierShipping: supplier?.shipping ?? "",
  });
  const labels = [
    ["supplierUrl", "Supplier product link", "url", 500],
    ["supplierCompany", "Supplier company or seller", "text", 120],
    ["supplierVariant", "Variant or supplier SKU", "text", 120],
    ["supplierItemCost", "Supplier item cost", "number", 11],
    ["supplierShipping", "Supplier shipping per unit", "number", 11],
  ] as const;
  return (
    <form action={submit} className={`${workspace.productForm} ${workspace.draftEditor}`}>
      <div className={workspace.draftFields}>
        <div className={workspace.draftField}>
          <label htmlFor={id + "-sales-channel"}>Where to sell</label>
          <select id={id + "-sales-channel"} name="salesChannel" defaultValue={salesChannel} disabled={pending}>
            {Object.entries(merchantSalesChannels).map(([channel, label]) => <option key={channel} value={channel}>{label}</option>)}
          </select>
        </div>
        <div className={workspace.draftField}>
          <label htmlFor={id + "-category"}>Storefront category (optional)</label>
          <input id={id + "-category"} name="category" maxLength={64}
            value={categoryValue} onChange={event => setCategoryValue(event.target.value)} disabled={pending} />
        </div>
        <div className={workspace.draftWideField}>
          <label htmlFor={id}>Product description</label>
          <textarea id={id} name="description" rows={4} maxLength={1000} value={descriptionValue} onChange={event => setDescriptionValue(event.target.value)} disabled={pending} />
        </div>
        <div className={workspace.draftField}>
          <label htmlFor={id + "-brand"}>Brand name (optional)</label>
          <input id={id + "-brand"} name="brand" maxLength={80} value={brandValue} onChange={event => setBrandValue(event.target.value)} disabled={pending} />
        </div>
        <div className={workspace.draftField}>
          <label htmlFor={id + "-video"}>Product video link (optional)</label>
          <input id={id + "-video"} name="videoUrl" type="url" maxLength={500} value={videoValue} onChange={event => setVideoValue(event.target.value)} disabled={pending} />
        </div>
      </div>
      {variants.length > 0 && <section className={workspace.previewStockTotals} aria-labelledby={`${id}-preview-stock-heading`}>
        <div className={workspace.previewStockHeading}>
          <h3 id={`${id}-preview-stock-heading`}>Buyer Preview stock</h3>
          <button type="button" className={workspace.secondaryButton} disabled={refreshingStock || checkingHold || pending}
            onClick={() => refreshStock(() => router.refresh())}>{refreshingStock ? "Refreshing stock…" : "Refresh stock"}</button>
        </div>
        <p>These totals use saved stock. Sold units count against availability until restocked.</p>
        <div className={workspace.previewStockScroll} role="region" aria-label="Stock by size" tabIndex={0}>
          <table className={workspace.previewStockTable}>
            <thead><tr>
              <th scope="col">Size and SKU</th><th scope="col">Configured</th><th scope="col">Held</th>
              <th scope="col">Sold</th><th scope="col">Available</th>
            </tr></thead>
            <tbody>{variants.map(({ size, sku, stock }) => {
              const totals = previewStockTotals && Object.hasOwn(previewStockTotals, sku) ? previewStockTotals[sku] : undefined;
              return <tr key={sku}>
                <th scope="row">{size}<span>{sku}</span></th><td>{stock}</td>
                <td>
                  {totals?.held ?? "—"}
                  {totals?.expiredHold && <button type="button" className={workspace.previewHoldAction}
                    aria-label={`Check expired hold for ${size}`} disabled={checkingHold || refreshingStock || pending}
                    onClick={() => checkHold(async () => {
                      setHoldFeedback("");
                      setHoldFeedback(await checkExpiredPreviewHold(market, id, sku));
                      router.refresh();
                    })}>{checkingHold ? "Checking hold…" : "Check expired hold"}</button>}
                </td><td>{totals?.sold ?? "—"}</td><td><strong>{totals?.available ?? "—"}</strong></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        {!previewStockTotals && <p role="status">The checkout totals are temporarily unavailable.</p>}
        {holdFeedback && <p role="status">{holdFeedback}</p>}
      </section>}
      <fieldset className={workspace.variantEditor} disabled={pending}>
        <legend>Size variants</legend>
        <input type="hidden" name="editVariants" value="1" />
        <p>Set a SKU and stock quantity for each size. A stock quantity of zero marks a size as sold out. A blank price uses the product price.</p>
        {rows.map((row, index) => (
          <div className={workspace.variantRow} key={row.key}>
            {([["size", "Size"], ["sku", "SKU"], ["stock", "Stock"]] as const).map(([field, label]) => (
              <label key={field}>
                {label}
                <input name={`variant${label === "SKU" ? "Sku" : label}`} required
                  type={field === "stock" ? "number" : "text"} min={field === "stock" ? 0 : undefined}
                  max={field === "stock" ? maxMerchantVariantStock : undefined} maxLength={48}
                  value={row[field]} onChange={event => {
                    const value = event.target.value;
                    setRows(current => current.map(item => item.key === row.key ? { ...item, [field]: value } : item));
                  }} />
              </label>
            ))}
            <button type="button" className={styles.secondary} aria-label={`Remove variant ${index + 1}`}
              onClick={() => setRows(current => current.filter(item => item.key !== row.key))}>Remove</button>
            <label>Storefront price (optional)
              <input name="variantPrice" type="number" min="0.01" max="99999999.99" step="0.01" value={row.price}
                onChange={event => {
                  const price = event.target.value;
                  setRows(current => current.map(item => item.key === row.key ? { ...item, price } : item));
                }} />
            </label>
            <label className={workspace.variantNote}>Size or fit notes (optional)
              <input name="variantNote" maxLength={100} value={row.sizeNote}
                onChange={event => {
                  const sizeNote = event.target.value;
                  setRows(current => current.map(item => item.key === row.key ? { ...item, sizeNote } : item));
                }} />
            </label>
          </div>
        ))}
        <button type="button" className={styles.secondary} disabled={rows.length >= maxMerchantVariants}
          onClick={() => {
            const key = nextRowKey.current++;
            setRows(current => [...current, { key, size: "", sku: "", stock: "0", price: "", sizeNote: "" }]);
          }}>Add size</button>
        <ImportVariantCsv onImport={imported => {
          const current = parseMerchantVariants(rows.map(row => ({
            ...row, stock: /^\d{1,6}$/.test(row.stock) ? Number(row.stock) : null, price: row.price || undefined,
          })));
          if (!current) return "Complete or remove the unfinished size rows before importing.";
          const next = mergeMerchantVariantCsv(current, imported);
          if (!next) return `Check for repeated sizes and keep the draft to ${maxMerchantVariants} sizes or fewer.`;
          const keys = new Map(rows.map(row => [row.sku.trim().toLowerCase(), row.key]));
          setRows(next.map(row => ({
            ...row, stock: String(row.stock), price: row.price ?? "", sizeNote: row.sizeNote ?? "", key: keys.get(row.sku.toLowerCase()) ?? nextRowKey.current++,
          })));
        }} />
      </fieldset>
      <details className={workspace.draftEstimate}>
        <summary>Edit Source by Link</summary>
        <div className={workspace.draftFields}>
          <div className={workspace.draftWideField}>
            <label htmlFor={id + "-supplier-platform"}>Source platform</label>
            <select id={id + "-supplier-platform"} name="supplierPlatform" value={source.supplierPlatform} disabled={pending}
              onChange={event => setSource({ ...source, supplierPlatform: event.target.value })}>
              <option value="">Suggest from the link</option>
              {Object.entries(supplierPlatforms).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
          {labels.map(([key, label, type, maxLength]) => (
            <div key={key} className={key === "supplierUrl" ? workspace.draftWideField : workspace.draftField}>
              <label htmlFor={id + "-" + key}>{label}</label>
              <input id={id + "-" + key} name={key} type={type} maxLength={maxLength} value={source[key]} disabled={pending}
                min={type === "number" ? "0" : undefined} step={type === "number" ? "0.01" : undefined}
                onChange={event => setSource({ ...source, [key]: event.target.value })} />
            </div>
          ))}
        </div>
      </details>
      <button className={styles.primary} disabled={pending}>{pending ? "Saving…" : "Save product details"}</button>
      {state.error && <p role="alert">{state.error}</p>}
      {state.saved && <p role="status">Product details saved.</p>}
    </form>
  );
}
