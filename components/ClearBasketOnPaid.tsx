"use client";

import { useEffect } from "react";
import { cartStorageKey } from "@/lib/storefront-market";

/** Empties the saved basket once its order is paid, so the customer starts fresh. Safe if storage is blocked. */
export default function ClearBasketOnPaid({ market, paid }: { market: "GB" | "NG"; paid: boolean }) {
  useEffect(() => {
    if (!paid) return;
    try {
      window.localStorage.removeItem(cartStorageKey(market));
      window.localStorage.removeItem("zayvi-order-idempotency-v2");
    } catch {
      /* nothing to clear */
    }
  }, [market, paid]);
  return null;
}
