"use client";

import { useEffect, useRef, useState } from "react";
import type { CartItem } from "@/components/CartDrawer";
import type { DraftOrderDetails, DraftOrderReceipt } from "@/lib/delivery";
import type { ContentMarket } from "@/lib/storefront-content";
import { cartStorageKey, marketDetails } from "@/lib/storefront-market";
import type { StorefrontProduct } from "@/lib/storefront-products";

const ORDER_IDEMPOTENCY_STORAGE_KEY = "zayvi-order-idempotency-v2";
type DraftAttempt = { fingerprint: string; key: string };
type PricedCartLine = Omit<CartItem, "price"> & { unitPrice: number };

export function useStorefrontBasket(marketCode: ContentMarket) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [pricingResult, setPricingResult] = useState<{ cart: CartItem[]; retry: number; subtotal: number | null; issue?: { message: string; item: Pick<CartItem, "id" | "selectedColor" | "selectedSize"> } } | null>(null);
  const [pricingRetry, setPricingRetry] = useState(0);
  const draftAttempt = useRef<DraftAttempt | null>(null);
  const currentPricing = pricingResult?.cart === cart && pricingResult.retry === pricingRetry ? pricingResult : null;
  const pricingState: "idle" | "checking" | "error" | "verified" = cart.length === 0 ? "idle" : !currentPricing ? "checking" :
    currentPricing.subtotal === null ? "error" : "verified";

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(cartStorageKey(marketCode));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const restored = parsed.filter(
            (item): item is CartItem =>
              item &&
              typeof item.id === "string" &&
              typeof item.name === "string" &&
              typeof item.image === "string" &&
              typeof item.emoji === "string" &&
              Number.isFinite(Number(item.price)) &&
              Number.isInteger(Number(item.qty)) &&
              Number(item.qty) > 0
          );
          setCart(restored.map((item) => ({
            ...item,
            qty: Number(item.qty),
            price: Number(item.price),
            selectedColor: typeof item.selectedColor === "string" ? item.selectedColor : undefined,
            selectedSize: typeof item.selectedSize === "string" ? item.selectedSize : undefined,
          })));
        }
      }
    } catch {
      setCart([]);
    } finally {
      setCartHydrated(true);
    }
  }, [marketCode]);

  useEffect(() => {
    if (!cartHydrated) return;

    try {
      window.localStorage.setItem(cartStorageKey(marketCode), JSON.stringify(cart));
    } catch {
      // Keep the current basket usable if browser storage is unavailable.
    }

    if (cart.length === 0) return;

    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 15_000);

    async function verifyCart() {
      try {
        const response = await fetch("/api/storefront/cart/price", {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            marketCode,
            items: cart.map((item) => ({
              id: item.id,
              qty: item.qty,
              selectedColor: item.selectedColor,
              selectedSize: item.selectedSize,
            })),
          }),
        });

        const payload = await response.json();

        if (!response.ok) {
          const item = response.status === 409 ? payload?.item : undefined;
          const affected = cart.find((line) => line.id === item?.id &&
            line.selectedColor === item.selectedColor && line.selectedSize === item.selectedSize);
          if (active && typeof payload?.error === "string" && affected) {
            setPricingResult({ cart, retry: pricingRetry, subtotal: null, issue: { message: payload.error, item: affected } });
            return;
          }
          throw new Error("Unable to verify cart pricing.");
        }

        const nextCart: CartItem[] = Array.isArray(payload.lines)
          ? payload.lines.map((line: PricedCartLine) => ({
              id: String(line.id),
              image: String(line.image || ""),
              name: String(line.name || ""),
              emoji: String(line.emoji || ""),
              price: Number(line.unitPrice),
              qty: Number(line.qty),
              selectedColor:
                typeof line.selectedColor === "string"
                  ? line.selectedColor
                  : undefined,
              selectedSize:
                typeof line.selectedSize === "string"
                  ? line.selectedSize
                  : undefined,
            }))
          : [];

        if (active) {
          const pricedCart = JSON.stringify(cart) === JSON.stringify(nextCart) ? cart : nextCart;
          setPricingResult({ cart: pricedCart, retry: pricingRetry, subtotal: Number(payload.subtotal || 0) });
          setCart((current) =>
            current === cart ? pricedCart : current
          );
        }
      } catch {
        if (active) {
          setPricingResult({ cart, retry: pricingRetry, subtotal: null });
        }
      } finally {
        clearTimeout(timer);
      }
    }

    verifyCart();

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [cart, cartHydrated, marketCode, pricingRetry]);

  const addToCart = (product: StorefrontProduct, qty = 1, color?: string, size?: string) => {
    setCart((prev) => {
      const ex = prev.find((i) => i.id === product.id && i.selectedColor === color && i.selectedSize === size);
      if (ex)
        return prev.map((i) =>
          i.id === product.id && i.selectedColor === color && i.selectedSize === size ? { ...i, qty: Math.min(20, i.qty + qty) } : i
        );
      return [
        ...prev,
        { id: product.id, image: product.image, name: product.name, emoji: product.emoji, price: product.price, qty: Math.min(20, qty), selectedColor: color, selectedSize: size },
      ];
    });
  };

  const removeFromCart = (id: string, color: string | undefined, size: string | undefined) =>
    setCart((p) => p.filter((i) => !(i.id === id && i.selectedColor === color && i.selectedSize === size)));

  const updateQty = (id: string, color: string | undefined, size: string | undefined, delta: number) =>
    setCart((p) =>
      p.map((i) =>
        i.id === id && i.selectedColor === color && i.selectedSize === size ? { ...i, qty: Math.min(20, Math.max(1, i.qty + delta)) } : i
      )
    );

  const cartCount = cart.reduce((a, i) => a + i.qty, 0);

  const createPreviewDraftOrder = async (details: DraftOrderDetails): Promise<DraftOrderReceipt> => {
    if (!details.customerName.trim() || !details.customerEmail.trim()) {
      throw new Error("Name and email are required.");
    }

    if (currentPricing?.subtotal == null) {
      throw new Error("Cart prices must be verified before saving an order.");
    }

    const request = JSON.stringify({
      customerName: details.customerName.trim(),
      customerEmail: details.customerEmail.trim().toLowerCase(),
      phone: details.phone?.trim() || null,
      deliveryAddress: details.deliveryAddress,
      marketCode,
      items: cart.map((item) => ({
        id: item.id,
        qty: item.qty,
        selectedColor: item.selectedColor || null,
        selectedSize: item.selectedSize || null,
      })),
    });

    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(request));
    const requestFingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");

    let idempotencyKey = draftAttempt.current?.fingerprint === requestFingerprint
      ? draftAttempt.current.key
      : "";

    if (!idempotencyKey) {
      try {
        const saved = window.localStorage.getItem(ORDER_IDEMPOTENCY_STORAGE_KEY);
        const parsed = saved ? JSON.parse(saved) : null;
        if (parsed?.fingerprint === requestFingerprint && typeof parsed.key === "string") {
          idempotencyKey = parsed.key;
        }
      } catch {
        // The in-memory attempt remains available if browser storage is blocked.
      }

      idempotencyKey ||= crypto.randomUUID();
      draftAttempt.current = { fingerprint: requestFingerprint, key: idempotencyKey };
      try {
        window.localStorage.setItem(ORDER_IDEMPOTENCY_STORAGE_KEY, JSON.stringify(draftAttempt.current));
      } catch {
        // A retry from this basket can still reuse the same key.
      }
    }

    const response = await fetch("/api/storefront/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...details,
        idempotencyKey,
        expectedSubtotalMinor: Math.round(currentPricing.subtotal * 100),
        marketCode,
        items: cart.map((item) => ({
          id: item.id,
          qty: item.qty,
          selectedColor: item.selectedColor,
          selectedSize: item.selectedSize,
        })),
      }),
    });

    const payload = await response.json();

    if (!response.ok) {
      if (payload?.code === "draft_subtotal_changed") {
        setPricingRetry((current) => current + 1);
      }
      throw new Error(payload?.error || "Unable to create Preview draft order.");
    }

    const orderNumber = String(payload?.order?.orderNumber || "");
    const order = payload?.order;
    const subtotal = order?.subtotal ?? (details.deliveryAddress ? undefined : order?.total);
    const shippingTotal = order?.shippingTotal ?? (details.deliveryAddress ? undefined : 0);

    if (
      !orderNumber || !order?.id || order.currency !== marketDetails[marketCode].currency ||
      !Number.isFinite(subtotal) || !Number.isFinite(shippingTotal) || !Number.isFinite(order.total)
    ) {
      throw new Error("Could not confirm the draft order totals. Try again.");
    }

    setCart([]);
    draftAttempt.current = null;
    try {
      window.localStorage.removeItem(cartStorageKey(marketCode));
      window.localStorage.removeItem(ORDER_IDEMPOTENCY_STORAGE_KEY);
    } catch {
      // A saved draft is successful even if browser storage cleanup fails.
    }

    return {
      orderNumber,
      currency: order.currency,
      subtotal,
      shippingTotal,
      total: order.total,
      buyerSquareCheckout: payload.buyerSquareCheckout === true,
      buyerTestCheckout: payload.buyerTestCheckout === true,
    };
  };

  const retryPricing = () => setPricingRetry((current) => current + 1);

  return { cart, cartCount, cartHydrated, verifiedSubtotal: currentPricing?.subtotal ?? null, pricingIssue: currentPricing?.issue, pricingState, addToCart, removeFromCart, updateQty, retryPricing, createPreviewDraftOrder };
}
