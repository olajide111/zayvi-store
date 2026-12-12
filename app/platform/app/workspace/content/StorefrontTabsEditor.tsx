"use client";

import { useState } from "react";
import {
  isMerchantCollectionsTab,
  merchantTabBodyLimit,
  merchantTabLimit,
  merchantTabTitleLimit,
  type MerchantStorefrontTab,
} from "@/lib/merchant-preview-content";
import styles from "./content-editor.module.css";

export default function StorefrontTabsEditor({ initialTabs }: { initialTabs: MerchantStorefrontTab[] }) {
  const [tabs, setTabs] = useState(initialTabs);

  function change(id: string, field: "title" | "body", value: string) {
    setTabs(current => current.map(tab => tab.id === id ? { ...tab, [field]: value } : tab));
  }

  function move(index: number, offset: number) {
    setTabs(current => {
      const next = [...current];
      const target = index + offset;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  return (
    <section className={styles.section} aria-labelledby="custom-tabs-heading">
      <h2 id="custom-tabs-heading">Custom storefront tabs</h2>
      <p>Use a tab named Collections to list one category per line, including categories awaiting stock. Other tabs can hold information such as a size guide or FAQs.</p>
      <div className={styles.tabs}>
        {tabs.map((tab, index) => (
          <fieldset className={styles.tab} key={tab.id}>
            <legend>{tab.title.trim() || "New tab"}</legend>
            <input type="hidden" name="tabId" value={tab.id} />
            <label htmlFor={`tab-title-${tab.id}`}>Tab name</label>
            <input id={`tab-title-${tab.id}`} name="tabTitle" required maxLength={merchantTabTitleLimit}
              value={tab.title} onChange={event => change(tab.id, "title", event.target.value)} />
            <label htmlFor={`tab-body-${tab.id}`}>{isMerchantCollectionsTab(tab) ? "Collection names, one per line" : "Page content"}</label>
            <textarea id={`tab-body-${tab.id}`} name="tabBody" required rows={4} maxLength={merchantTabBodyLimit}
              value={tab.body} onChange={event => change(tab.id, "body", event.target.value)} />
            <div className={styles.controls}>
              <button type="button" aria-label={`Move ${tab.title || "new tab"} up`} disabled={index === 0} onClick={() => move(index, -1)}>Move up</button>
              <button type="button" aria-label={`Move ${tab.title || "new tab"} down`} disabled={index === tabs.length - 1} onClick={() => move(index, 1)}>Move down</button>
              <button type="button" aria-label={`Remove ${tab.title || "new tab"}`}
                onClick={() => setTabs(current => current.filter(item => item.id !== tab.id))}>Remove tab</button>
            </div>
          </fieldset>
        ))}
      </div>
      <button type="button" className={styles.addTab} disabled={tabs.length >= merchantTabLimit} onClick={() => {
        const id = crypto.randomUUID();
        setTabs(current => current.length < merchantTabLimit ? [...current, { id, title: "", body: "" }] : current);
      }}>Add a tab</button>
      {tabs.length >= merchantTabLimit && <p>All {merchantTabLimit} custom tab slots are in use.</p>}
    </section>
  );
}
