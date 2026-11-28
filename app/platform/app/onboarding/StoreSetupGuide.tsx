"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { BUSINESS_TYPES } from "@/lib/theme-studio";
import styles from "../../platform.module.css";

const draftStorageKey = "zayvi-merchant-setup-brief-v1";
const draftEvent = "zayvi-merchant-setup-brief";
const fulfilmentOptions = {
  own_stock: "I hold my own stock",
  supplier_fulfilled: "My suppliers fulfil orders",
  hybrid: "Both",
} as const;

type Draft = {
  storeName: string;
  industry: (typeof BUSINESS_TYPES)[number];
  market: keyof typeof INITIAL_MARKETS;
  fulfilment: keyof typeof fulfilmentOptions;
};

function parseDraft(value: unknown): Draft | null {
  if (!value || typeof value !== "object") return null;
  const { storeName, industry, market, fulfilment } = value as Record<string, unknown>;
  const cleanName = typeof storeName === "string" ? storeName.trim() : "";
  if (!cleanName || cleanName.length > 80 || /\p{Cc}/u.test(cleanName) ||
      typeof industry !== "string" || !BUSINESS_TYPES.some(option => option === industry) ||
      typeof market !== "string" || !Object.hasOwn(INITIAL_MARKETS, market) ||
      typeof fulfilment !== "string" || !Object.hasOwn(fulfilmentOptions, fulfilment)) return null;
  return { storeName: cleanName, industry, market, fulfilment } as Draft;
}

function storedValue() {
  try { return window.localStorage.getItem(draftStorageKey); }
  catch { return null; }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(draftEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(draftEvent, onChange);
  };
}

export default function StoreSetupGuide() {
  const persisted = useSyncExternalStore(subscribe, storedValue, () => undefined);
  const [unsaved, setUnsaved] = useState<Draft | null>(null);
  const [message, setMessage] = useState("");
  let saved: Draft | null = null;
  try { if (persisted) saved = parseDraft(JSON.parse(persisted)); }
  catch { /* Ignore stale or malformed browser drafts. */ }
  const draft = unsaved ?? saved;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const next = parseDraft(Object.fromEntries(values));
    if (!next) {
      setMessage("Enter a store name and select a category, market and fulfilment method.");
      return;
    }
    try {
      window.localStorage.setItem(draftStorageKey, JSON.stringify(next));
      setUnsaved(null);
      setMessage("Store brief saved in this browser.");
      window.dispatchEvent(new Event(draftEvent));
    } catch {
      setUnsaved(next);
      setMessage("This browser blocked storage. You can review your brief here until you leave the page.");
    }
  }

  return (
    <section className={styles.onboardingForm} aria-labelledby="store-brief-heading">
      <h2 id="store-brief-heading">Your store brief</h2>
      <form key={persisted ?? "empty"} onSubmit={save}>
        <fieldset disabled={persisted === undefined}>
          <label htmlFor="brief-name">Store name</label>
          <input id="brief-name" name="storeName" defaultValue={draft?.storeName} maxLength={80} required autoComplete="organization" />
          <label htmlFor="brief-industry">Business category</label>
          <select id="brief-industry" name="industry" defaultValue={draft?.industry ?? ""} required>
            <option value="" disabled>Select a category</option>
            {BUSINESS_TYPES.map(type => <option key={type}>{type}</option>)}
          </select>
          <label htmlFor="brief-market">First selling market</label>
          <select id="brief-market" name="market" defaultValue={draft?.market ?? ""} required>
            <option value="" disabled>Select a market</option>
            {Object.values(INITIAL_MARKETS).map(market => <option key={market.countryCode} value={market.countryCode}>{market.name} ({market.currency})</option>)}
          </select>
          <label htmlFor="brief-fulfilment">How will you fulfil orders?</label>
          <select id="brief-fulfilment" name="fulfilment" defaultValue={draft?.fulfilment ?? ""} required>
            <option value="" disabled>Select a fulfilment method</option>
            {Object.entries(fulfilmentOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <button className={styles.primary} type="submit">Save store brief</button>
        </fieldset>
      </form>
      <p className={styles.onboardingFeedback} role="status">{message}</p>
      {draft && (
        <dl className={styles.onboardingSummary} aria-label="Store brief summary">
          <div><dt>Store</dt><dd>{draft.storeName}</dd></div>
          <div><dt>Business category</dt><dd>{draft.industry}</dd></div>
          <div><dt>First market</dt><dd>{INITIAL_MARKETS[draft.market].name} ({INITIAL_MARKETS[draft.market].currency})</dd></div>
          <div><dt>Fulfilment</dt><dd>{fulfilmentOptions[draft.fulfilment]}</dd></div>
        </dl>
      )}
    </section>
  );
}
