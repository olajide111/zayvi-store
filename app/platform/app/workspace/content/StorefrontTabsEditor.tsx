"use client";

import { Fragment, useState } from "react";
import {
  declaredMerchantCollectionEntries,
  isMerchantCollectionsTab,
  merchantCollectionsTabTitle,
  merchantTabBodyLimit,
  merchantTabLimit,
  merchantTabTitleLimit,
  type MerchantStorefrontTab,
} from "@/lib/merchant-preview-content";
import styles from "./content-editor.module.css";
import CollectionCards from "./CollectionCards";
import { isOlaDesignArtworkTab, isOlaProductPhotosTab, olaCollectionDesigns, olaDesignArtworkTab, olaProductPhotosTab } from "@/lib/ola-collection-designs";

export default function StorefrontTabsEditor({ initialTabs, olaArtwork = false }: { initialTabs: MerchantStorefrontTab[]; olaArtwork?: boolean }) {
  const [tabs, setTabs] = useState(initialTabs);
  const collectionTab = tabs.find(isMerchantCollectionsTab);
  const customTabs = tabs.filter(tab => tab.id !== collectionTab?.id);

  function change(id: string, field: "title" | "body", value: string) {
    setTabs(current => current.map(tab => tab.id === id ? { ...tab, [field]: value } : tab));
  }

  function move(index: number, offset: number) {
    const source = customTabs[index];
    const destination = customTabs[index + offset];
    if (!destination) return;
    setTabs(current => {
      const next = [...current];
      const from = next.findIndex(tab => tab.id === source.id);
      const to = next.findIndex(tab => tab.id === destination.id);
      if (from < 0 || to < 0) return current;
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  }

  function saveCollections(body: string) {
    if (collectionTab) {
      if (body) change(collectionTab.id, "body", body);
      else setTabs(current => current.filter(tab => tab.id !== collectionTab.id));
    } else if (body) {
      const id = crypto.randomUUID();
      setTabs(current => current.length < merchantTabLimit ? [...current, { id, title: merchantCollectionsTabTitle, body }] : current);
    }
  }

  return (
    <>
      <CollectionCards entries={declaredMerchantCollectionEntries(tabs)} onChange={saveCollections}
        canAdd={Boolean(collectionTab) || tabs.length < merchantTabLimit} />
      {tabs.filter(tab => tab.id !== collectionTab?.id || tab.body.trim()).map(tab => (
        <Fragment key={tab.id}>
          <input type="hidden" name="tabId" value={tab.id} />
          <input type="hidden" name="tabTitle" value={tab.title} />
          <input type="hidden" name="tabBody" value={tab.body} />
        </Fragment>
      ))}
      <section id="storefront-custom-tabs" className={styles.section} aria-labelledby="custom-tabs-heading">
        <h2 id="custom-tabs-heading">Custom storefront tabs</h2>
        <p>Add pages for information such as a size guide or FAQs.</p>
        <div className={styles.tabs}>
          {customTabs.map((tab, index) => (
            <fieldset className={styles.tab} key={tab.id}>
              <legend>{tab.title.trim() || "New tab"}</legend>
              <label htmlFor={`tab-title-${tab.id}`}>Tab name</label>
              <input id={`tab-title-${tab.id}`} required maxLength={merchantTabTitleLimit}
                value={tab.title} onChange={event => change(tab.id, "title", event.target.value)} />
              <label htmlFor={`tab-body-${tab.id}`}>{olaArtwork && isOlaDesignArtworkTab(tab.title) ? "Artwork directory and optional slot IDs" : olaArtwork && isOlaProductPhotosTab(tab.title) ? "Photo directory and approved product IDs" : "Page content"}</label>
              <textarea id={`tab-body-${tab.id}`} required rows={4} maxLength={merchantTabBodyLimit}
                value={tab.body} onChange={event => change(tab.id, "body", event.target.value)} />
              <div className={styles.controls}>
                <button type="button" aria-label={`Move ${tab.title || "new tab"} up`} disabled={index === 0} onClick={() => move(index, -1)}>Move up</button>
                <button type="button" aria-label={`Move ${tab.title || "new tab"} down`} disabled={index === customTabs.length - 1} onClick={() => move(index, 1)}>Move down</button>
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
        {olaArtwork && <details>
          <summary>Replace Ola’s collection artwork</summary>
          <p>Upload WebP images to your HTTPS image directory and name them with the slot IDs below. Add a tab named {olaDesignArtworkTab}. Enter the directory URL on line one. On line two, enter <code>all</code> or the specific slot IDs separated by commas. Preview the draft before publishing.</p>
          <ul>{olaCollectionDesigns.map(([key, name]) => <li key={key}>{name} <code>{key}-1.webp</code> to <code>{key}-4.webp</code></li>)}</ul>
        </details>}
        {olaArtwork && <details>
          <summary id="catalogue-photo-guide">Add photos to catalogue products</summary>
          <p>Use a photo of the exact garment you stock or have permission to sell and photograph. Upload each WebP image to your HTTPS image directory with its catalogue draft ID as the filename. Add a tab named {olaProductPhotosTab}, enter the directory URL, then list the approved draft IDs on the second line, separated by commas.</p>
        </details>}
      </section>
    </>
  );
}
