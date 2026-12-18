"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { BUSINESS_TYPES } from "@/lib/theme-studio";
import { merchantFulfilmentOptions as fulfilmentOptions } from "@/lib/merchant-first-product";
import styles from "./merchant-entry.module.css";

const draftStorageKey = "zayvi-merchant-setup-brief-v1";
const draftEvent = "zayvi-merchant-setup-brief";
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

export function useMatchingStoreBrief(linkedStoreName?: string) {
  const persisted = useSyncExternalStore(subscribe, storedValue, () => undefined);
  let saved: Draft | null = null;
  try { if (persisted) saved = parseDraft(JSON.parse(persisted)); }
  catch { /* Ignore stale or malformed browser drafts. */ }
  const draft = !linkedStoreName || saved?.storeName === linkedStoreName ? saved : null;
  return { persisted, draft };
}

export default function StoreSetupGuide({ linkedStoreName }: { linkedStoreName?: string }) {
  const { persisted, draft } = useMatchingStoreBrief(linkedStoreName);
  const [message, setMessage] = useState("");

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
      setMessage("Store brief saved on this browser.");
      window.dispatchEvent(new Event(draftEvent));
    } catch {
      setMessage("This browser blocked storage. You can review your brief here until you leave the page.");
    }
  }

  return (
    <section className={styles.briefCard} aria-labelledby="store-brief-heading">
      <h2 id="store-brief-heading">Your store brief</h2>
      <p>This brief saves on this browser.</p>
      <form key={persisted ?? "empty"} onSubmit={save} onChange={() => setMessage("")}>
        <fieldset className={styles.briefFields} disabled={persisted === undefined}>
          <div className={styles.briefField}>
            <label htmlFor="brief-name">Store name</label>
            <input id="brief-name" name="storeName" defaultValue={linkedStoreName ?? draft?.storeName} readOnly={Boolean(linkedStoreName)} maxLength={80} required autoComplete="organization" />
          </div>
          <div className={styles.briefField}>
            <label htmlFor="brief-industry">Business category</label>
            <select id="brief-industry" name="industry" defaultValue={draft?.industry ?? ""} required>
              <option value="" disabled>Select a category</option>
              {BUSINESS_TYPES.map(type => <option key={type}>{type}</option>)}
            </select>
          </div>
          <div className={styles.briefField}>
            <label htmlFor="brief-market">First selling market</label>
            <select id="brief-market" name="market" defaultValue={draft?.market ?? ""} required>
              <option value="" disabled>Select a market</option>
              {Object.values(INITIAL_MARKETS).map(market => <option key={market.countryCode} value={market.countryCode}>{market.name} ({market.currency})</option>)}
            </select>
          </div>
          <div className={styles.briefField}>
            <label htmlFor="brief-fulfilment">How will you fulfil orders?</label>
            <select id="brief-fulfilment" name="fulfilment" defaultValue={draft?.fulfilment ?? ""} required>
              <option value="" disabled>Select a fulfilment method</option>
              {Object.entries(fulfilmentOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <button className={styles.primary} type="submit">Save store brief</button>
        </fieldset>
      </form>
      <p className={styles.briefFeedback} role="status">{message}</p>
    </section>
  );
}
