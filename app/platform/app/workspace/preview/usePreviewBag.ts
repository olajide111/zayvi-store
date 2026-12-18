"use client";

import { useState, useSyncExternalStore } from "react";

const bagChange = "zayvi-preview-bag-change";

function subscribeToBag(notify: () => void) {
  window.addEventListener(bagChange, notify);
  return () => window.removeEventListener(bagChange, notify);
}

const serverBag = () => null;

export function usePreviewBag(storeId: string, market: "GB" | "NG") {
  const key = `zayvi:merchant-preview-bag:${storeId}:${market}`;
  const [transientId, setTransientId] = useState<string>();
  const storedId = useSyncExternalStore(subscribeToBag, () => {
    try { return sessionStorage.getItem(key); } catch { return null; }
  }, serverBag);

  function selectProduct(id?: string) {
    try {
      if (id) sessionStorage.setItem(key, id);
      else sessionStorage.removeItem(key);
      window.dispatchEvent(new Event(bagChange));
    } catch {
      setTransientId(id);
    }
  }

  return [storedId ?? transientId, selectProduct] as const;
}
