"use client";

import { supplierPlatforms } from "@/lib/merchant-first-product";
import { useState } from "react";
import type { MerchantOrderSummary, SupplierDelivery } from "@/lib/merchant-orders";
import workspace from "../workspace.module.css";
import styles from "./orders.module.css";

type BuyingOrder = {
  reference: string;
  currency: string;
  delivery: SupplierDelivery;
  items: NonNullable<MerchantOrderSummary["supplierItems"]>;
};

const fields = [
  ["variant", "Variant or SKU"], ["quantity", "Quantity"], ["itemCost", "Supplier item cost"],
  ["shipping", "Supplier shipping per unit"], ["recipient", "Recipient"], ["line1", "Address line 1"],
  ["line2", "Address line 2"], ["city", "Town or city"], ["region", "County or state"], ["postcode", "Postcode"],
] as const;
type Field = (typeof fields)[number][0];
type BuyingDetails = Record<Field, string>;
type BuyingLine = {
  id: string;
  reference: string;
  currency: string;
  country: SupplierDelivery["countryCode"];
  product: string;
  url: string;
  site: string;
  company: string;
  platform: string;
  group: string;
  details: BuyingDetails;
};

function ready(details: BuyingDetails, country: BuyingLine["country"]) {
  const money = /^\d{1,8}(?:\.\d{1,2})?$/;
  return /^[1-9]\d{0,2}$/.test(details.quantity) && money.test(details.itemCost) &&
    Number(details.itemCost) > 0 && money.test(details.shipping) &&
    [details.recipient, details.line1, details.city].every(value => value.trim().length > 0) &&
    (country === "GB"
      ? /^(?:GIR0AA|[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2})$/.test(details.postcode.toUpperCase().replace(/\s/g, ""))
      : Boolean(details.region.trim()) && (!details.postcode.trim() || /^\d{6}$/.test(details.postcode.trim())));
}

function csvCell(value: string) {
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  const safe = /^[=+\-@]/.test(clean) ? "'" + clean : clean;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function download(rows: BuyingLine[], filename: string) {
  const columns = ["Zayvi order", "Product", "Supplier link", "Source platform", "Supplier company or seller", "Currency", ...fields.map(([, label]) => label), "Country"];
  const csv = [columns, ...rows.map(row => [
    row.reference, row.product, row.url, row.platform, row.company, row.currency, ...fields.map(([name]) => row.details[name]), row.country,
  ])].map(row => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export default function SupplierBuyingQueue({ orders, recordPurchase }: {
  orders: BuyingOrder[];
  recordPurchase?: (form: FormData) => Promise<void>;
}) {
  const [site, setSite] = useState("");
  const [edited, setEdited] = useState<Record<string, Partial<BuyingDetails>>>({});
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [exportStatus, setExportStatus] = useState("");
  const rows = orders.flatMap(order => order.items.map(({ id, name, quantity, source }): BuyingLine => {
    const site = new URL(source.url).hostname;
    const company = source.company ?? "";
    const platform = supplierPlatforms[source.platform ?? "unknown"];
    const group = JSON.stringify([site, platform, company.toLowerCase(), order.currency]);
    return {
      id, reference: order.reference, currency: order.currency, country: order.delivery.countryCode,
      product: name, url: source.url, site, company, platform, group,
      details: {
        ...order.delivery, variant: source.variant, quantity: String(quantity),
        itemCost: source.itemCost, shipping: source.shipping, ...edited[id],
      },
    };
  }));
  const groups = new Map(rows.map(row => [row.group, [row.platform, row.company || "Unknown seller", row.site, row.currency].join(" · ")]));
  const sites = Array.from(groups.keys()).sort();
  const currentSite = sites.includes(site) ? site : sites[0];
  const visible = rows.filter(row => row.group === currentSite);
  const batch = visible.filter(row => row.company && selected[row.id] && ready(row.details, row.country));

  if (!rows.length) return null;

  function exportLines(lines: BuyingLine[], filename: string) {
    download(lines, filename);
    const lineCount = lines.length === 1 ? "1 order line" : `${lines.length} order lines`;
    setExportStatus(`CSV prepared with ${lineCount}.`);
  }

  return (
    <section className={styles.buyingQueue} aria-labelledby="supplier-buying-heading">
      <h2 id="supplier-buying-heading">Supplier buying queue</h2>
      <p>Check the supplier’s current price, stock and delivery before ordering. Edits apply to this download only.</p>
      <div className={styles.buyingHeader}>
        <label>Supplier or platform
          <select value={currentSite} onChange={event => setSite(event.target.value)}>
            {sites.map(option => <option key={option} value={option}>{groups.get(option)}</option>)}
          </select>
        </label>
        <button className={workspace.primaryButton} type="button" disabled={!batch.length} onClick={() => exportLines(batch, "zayvi-supplier-orders-batch.csv")}>
          Download selected ({batch.length})
        </button>
      </div>
      <div role="status">{exportStatus && <p>{exportStatus}</p>}</div>
      <ul className={styles.buyingList}>
        {visible.map(row => {
          const valid = ready(row.details, row.country);
          return (
            <li key={row.id} className={styles.order}>
              <details>
                <summary>{row.reference} · {row.product} · Qty {row.details.quantity}</summary>
                <p><a href={row.url} className={workspace.inlineLink} target="_blank" rel="noopener noreferrer">Open supplier listing</a></p>
                <div className={styles.buyingFields}>
                  {fields.map(([name, label]) => (
                    <label key={name}>{label}
                      <input value={row.details[name]} maxLength={120} onChange={event => {
                        const value = event.target.value;
                        setEdited(previous => ({ ...previous, [row.id]: { ...previous[row.id], [name]: value } }));
                        setSelected(previous => ({ ...previous, [row.id]: false }));
                      }} />
                    </label>
                  ))}
                </div>
                <p>Delivery: {row.country} · Currency: {row.currency}</p>
                <p>Supplier total: {row.currency} {((Number(row.details.itemCost) + Number(row.details.shipping)) * Number(row.details.quantity) || 0).toFixed(2)}</p>
                {!valid && <p>Complete the quantity, costs and delivery address before exporting.</p>}
                {!row.company && <p>Unknown seller. Download this line on its own, or record the seller on the product before batching.</p>}
                <div className={styles.buyingHeader}>
                  <label><input type="checkbox" disabled={!valid || !row.company} checked={Boolean(selected[row.id]) && valid && Boolean(row.company)}
                    onChange={event => {
                      const checked = event.target.checked;
                      setSelected(previous => ({ ...previous, [row.id]: checked }));
                    }} /> Select for batch</label>
                  <button className={workspace.secondaryButton} type="button" disabled={!valid} onClick={() => exportLines([row], `zayvi-supplier-${row.reference.replace(/[^A-Za-z0-9_-]/g, "-")}.csv`)}>Download this line</button>
                </div>
                {recordPurchase && (
                  <form action={recordPurchase} className={styles.buyingHeader}>
                    <input type="hidden" name="itemId" value={row.id} />
                    <label>Supplier order reference
                      <input name="reference" required maxLength={120} />
                    </label>
                    <button type="submit" className={workspace.primaryButton}>Record supplier order</button>
                  </form>
                )}
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
