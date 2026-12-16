"use client";

import { useState, useEffect, useRef } from "react";
import type { StorefrontProduct, StorefrontProductsResponse } from "@/lib/storefront-products";
import Header from "@/components/Header";
import Hero from "@/components/Hero";
import TrustBar from "@/components/TrustBar";
import BestSellers from "@/components/BestSellers";
import CategoryGrid from "@/components/CategoryGrid";
import ProductCard from "@/components/ProductCard";
import CartDrawer, { type CartItem } from "@/components/CartDrawer";
import QuickView from "@/components/QuickView";
import Newsletter from "@/components/Newsletter";
import Footer from "@/components/Footer";


const PREVIEW_PRODUCTS: StorefrontProduct[] = [
  { id: "p1", name: "Contour Memory Pillow", category: "Sleep", price: 39, currency: "GBP", marketCode: "GB", image: "https://images.unsplash.com/photo-1584100936595-c0654b55a2e2?w=600&q=80", colors: [], sizes: [], desc: "", longDesc: "", features: [], badge: "", status: "active", lifecycleStatus: "active", publicationStatus: "not_listed", availabilityStatus: "available", canonicalCode: "", slug: "", emoji: "" },
  { id: "p2", name: "Echo Foam Roller", category: "Movement", price: 29, currency: "GBP", marketCode: "GB", image: "https://images.unsplash.com/photo-1518611012118-696072aa579a?w=600&q=80", colors: [], sizes: [], desc: "", longDesc: "", features: [], badge: "", status: "active", lifecycleStatus: "active", publicationStatus: "not_listed", availabilityStatus: "available", canonicalCode: "", slug: "", emoji: "" },
  { id: "p3", name: "Essential Daypack", category: "Bags", price: 78, currency: "GBP", marketCode: "GB", image: "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=600&q=80", colors: [{name:"Olive",hex:"#5a6b4a"}], sizes: [], desc: "", longDesc: "", features: [], badge: "", status: "active", lifecycleStatus: "active", publicationStatus: "not_listed", availabilityStatus: "available", canonicalCode: "", slug: "", emoji: "" },
  { id: "p4", name: "Everyday Tote", category: "Bags", price: 52, currency: "GBP", marketCode: "GB", image: "https://images.unsplash.com/photo-1590874103328-eac38a683ce7?w=600&q=80", colors: [], sizes: [], desc: "", longDesc: "", features: [], badge: "", status: "active", lifecycleStatus: "active", publicationStatus: "not_listed", availabilityStatus: "available", canonicalCode: "", slug: "", emoji: "" },
];

const STORE_COLOR = "#171714";
const CART_STORAGE_KEY = "zayvi-cart-v2";
const ORDER_IDEMPOTENCY_STORAGE_KEY = "zayvi-order-idempotency-v1";

const PAGES: Record<string, { title: string; body: string }> = {
  privacy: {
    title: "Privacy Policy",
    body: "Last updated: March 2025\n\nZAYVI is committed to protecting your privacy. We collect name, email and shipping address only to fulfil orders. Payment is handled securely — we never store card details.\n\nWe do not sell your data. Contact hello@zayvi.store for any requests.",
  },
  returns: {
    title: "Returns Policy",
    body: "Our returns terms are being finalised and will be published before purchasing is enabled. Please check back for the policy that applies to your destination market.",
  },
  shipping: {
    title: "Shipping Information",
    body: "Shipping availability, delivery estimates and charges will be confirmed for each destination market before checkout is enabled. No delivery estimate is currently being offered.",
  },
  tracking: {
    title: "Track Your Order",
    body: "Check your email for the tracking link once your order ships. Allow 24–48 hours for tracking to update.\n\nNeed help? Email hello@zayvi.store with your order number.",
  },
  contact: {
    title: "Contact Us",
    body: "Email: hello@zayvi.store\n\nWe aim to reply within 24 hours on business days. Include your order number for the fastest help.",
  },
  faqs: {
    title: "FAQs",
    body: "The store is in preview while products, market availability, delivery terms and returns policies are being verified. Purchasing is not currently enabled.",
  },
  about: {
    title: "About ZAYVI",
    body: "Zayvi is developing a considered retail experience for travel, everyday carry and daily living. The catalogue shown here is a design preview, not a live offer for sale.",
  },
  affiliate: {
    title: "Affiliate Programme",
    body: "Earn commission by sharing ZAYVI products. Email hello@zayvi.store to apply.",
  },
};

function PageModal({ pageKey, onClose }: { pageKey: string; onClose: () => void }) {
  const p = PAGES[pageKey];
  if (!p) return null;
  return (
    <>
      <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", zIndex: 1400, backdropFilter: "blur(4px)" }} />
      <div style={{ position: "fixed", inset: 0, zIndex: 1401, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div style={{ background: "#fff", borderRadius: 20, width: "100%", maxWidth: 560, maxHeight: "85vh", overflowY: "auto", boxShadow: "0 32px 80px rgba(0,0,0,.3)" }}>
          <div style={{ padding: "20px 24px", borderBottom: "1px solid #f0f0f0", display: "flex", justifyContent: "space-between", alignItems: "center", position: "sticky", top: 0, background: "#fff" }}>
            <div style={{ fontSize: 18, fontWeight: 800 }}>{p.title}</div>
            <button onClick={onClose} style={{ width: 34, height: 34, borderRadius: "50%", border: "1px solid #eee", background: "#fafafa", cursor: "pointer" }}>✕</button>
          </div>
          <div style={{ padding: 24 }}>
            {p.body.split("\n\n").map((para, i) => (
              <p key={i} style={{ fontSize: 14, color: "#555", lineHeight: 1.8, marginBottom: 16, whiteSpace: "pre-line" }}>{para}</p>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

export default function Home() {
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [marketCode, setMarketCode] = useState<"GB" | "NG">("GB");
  const [marketReady, setMarketReady] = useState(false);
  const [catalogueLoading, setCatalogueLoading] = useState(true);
  const [catalogueError, setCatalogueError] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [verifiedSubtotal, setVerifiedSubtotal] = useState<number | null>(null);
  const [pricingState, setPricingState] = useState<"idle" | "checking" | "verified" | "error">("idle");
  const [cartOpen, setCartOpen] = useState(false);
  const [qv, setQv] = useState<StorefrontProduct | null>(null);
  const [cat, setCat] = useState("All");
  const [scrolled, setScrolled] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [page, setPage] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const bestRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fn = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", fn);
    return () => window.removeEventListener("scroll", fn);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadMarket() {
      const requested = new URLSearchParams(window.location.search)
        .get("market")
        ?.toUpperCase();
      try {
        const response = await fetch("/api/storefront/market-settings", { cache: "no-store" });
        const settings = await response.json();
        const enabled = Array.isArray(settings.enabledMarkets) ? settings.enabledMarkets : ["GB", "NG"];
        const preferred = requested === "NG" || requested === "GB" ? requested : settings.defaultMarket;
        const market = enabled.includes(preferred) ? preferred : (settings.defaultMarket || "GB");
        if (!cancelled) setMarketCode(market === "NG" ? "NG" : "GB");
      } catch {
        if (!cancelled) setMarketCode(requested === "NG" ? "NG" : "GB");
      } finally {
        if (!cancelled) setMarketReady(true);
      }
    }
    loadMarket();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!marketReady) return;

    let cancelled = false;

    async function loadProducts() {
      try {
        setCatalogueLoading(true);
        const response = await fetch(
          `/api/storefront/products?market=${encodeURIComponent(marketCode)}`,
          { cache: "no-store" }
        );
        const payload = (await response.json()) as StorefrontProductsResponse & {
          error?: string;
        };

        if (!response.ok) {
          throw new Error(payload.error || "Unable to load the catalogue.");
        }

        if (!cancelled) {
          setProducts(Array.isArray(payload.products) ? payload.products : []);
          setCatalogueError("");
        }
      } catch (error) {
        if (!cancelled) {
          setProducts(PREVIEW_PRODUCTS);
          setCatalogueError("");
        }
      } finally {
        if (!cancelled) setCatalogueLoading(false);
      }
    }

    loadProducts();
    return () => {
      cancelled = true;
    };
  }, [marketCode, marketReady]);

  useEffect(() => {
    if (!marketReady) return;
    setCartHydrated(false);
    setCart([]);
    try {
      const raw = window.localStorage.getItem(`${CART_STORAGE_KEY}-${marketCode}`);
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
          setCart(restored.map((item) => ({ ...item, qty: Number(item.qty), price: Number(item.price) })));
        }
      }
    } catch {
      window.localStorage.removeItem(`${CART_STORAGE_KEY}-${marketCode}`);
    } finally {
      setCartHydrated(true);
    }
  }, [marketCode, marketReady]);

  useEffect(() => {
    if (!cartHydrated || !marketReady) return;

    window.localStorage.setItem(`${CART_STORAGE_KEY}-${marketCode}`, JSON.stringify(cart));

    if (cart.length === 0) {
      setVerifiedSubtotal(0);
      setPricingState("idle");
      return;
    }

    let cancelled = false;

    async function verifyCart() {
      setPricingState("checking");

      try {
        const response = await fetch("/api/storefront/cart/price", {
          method: "POST",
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
          throw new Error(payload?.error || "Unable to verify cart pricing.");
        }

        const nextCart: CartItem[] = Array.isArray(payload.lines)
          ? payload.lines.map((line: any) => ({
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

        if (!cancelled) {
          setVerifiedSubtotal(Number(payload.subtotal || 0));
          setPricingState("verified");
          setCart((current) =>
            JSON.stringify(current) === JSON.stringify(nextCart)
              ? current
              : nextCart
          );
        }
      } catch {
        if (!cancelled) {
          setVerifiedSubtotal(null);
          setPricingState("error");
        }
      }
    }

    verifyCart();

    return () => {
      cancelled = true;
    };
  }, [cart, cartHydrated, marketCode, marketReady]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  const scrollToGrid = () => gridRef.current?.scrollIntoView({ behavior: "smooth" });
  const scrollToBest = () => bestRef.current?.scrollIntoView({ behavior: "smooth" });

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
    showToast(`✓ ${product.name} added`);
    setCartOpen(true);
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
  const categories = ["All", ...new Set(products.map((p) => p.category))];
  const filtered =
    cat === "All" ? products : products.filter((p) => p.category === cat);

  const createPreviewDraftOrder = async (details: {
    customerName: string;
    customerEmail: string;
    phone?: string;
  }) => {
    const requestFingerprint = JSON.stringify({
      customerName: details.customerName.trim(),
      customerEmail: details.customerEmail.trim().toLowerCase(),
      phone: details.phone?.trim() || null,
      marketCode,
      items: cart.map((item) => ({
        id: item.id,
        qty: item.qty,
        selectedColor: item.selectedColor || null,
        selectedSize: item.selectedSize || null,
      })),
    });

    let idempotencyKey = "";

    try {
      const saved = window.localStorage.getItem(ORDER_IDEMPOTENCY_STORAGE_KEY);
      const parsed = saved ? JSON.parse(saved) : null;

      if (
        parsed &&
        parsed.fingerprint === requestFingerprint &&
        typeof parsed.key === "string"
      ) {
        idempotencyKey = parsed.key;
      }
    } catch {
      window.localStorage.removeItem(ORDER_IDEMPOTENCY_STORAGE_KEY);
    }

    if (!idempotencyKey) {
      idempotencyKey = crypto.randomUUID();
      window.localStorage.setItem(
        ORDER_IDEMPOTENCY_STORAGE_KEY,
        JSON.stringify({
          fingerprint: requestFingerprint,
          key: idempotencyKey,
        })
      );
    }
    if (!details.customerName.trim() || !details.customerEmail.trim()) {
      throw new Error("Name and email are required.");
    }

    if (pricingState !== "verified") {
      throw new Error("Cart prices must be verified before saving an order.");
    }

    const response = await fetch("/api/storefront/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...details,
        idempotencyKey,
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
      throw new Error(payload?.error || "Unable to create Preview draft order.");
    }

    const orderNumber = String(payload?.order?.orderNumber || "");
    const orderId = String(payload?.order?.id || "");

    if (!orderNumber || !orderId) {
      throw new Error("Draft order was created without an order identifier.");
    }

    setCart([]);
    window.localStorage.removeItem(`${CART_STORAGE_KEY}-${marketCode}`);
    window.localStorage.removeItem(ORDER_IDEMPOTENCY_STORAGE_KEY);
    showToast(`Draft order ${orderNumber} created`);

    return { orderNumber, orderId };
  };

  return (
    <div style={{ minHeight: "100vh", background: "#faf8f5", fontFamily: "system-ui, -apple-system, sans-serif", color: "#1a1a1a" }}>

      <Header
        cartCount={cartCount}
        onCartOpen={() => setCartOpen(true)}
        onShopAll={() => { setCat("All"); scrollToGrid(); }}
        onCategory={(c) => { setCat(c); scrollToGrid(); }}
        scrolled={scrolled}
      />

      <section ref={gridRef} style={{ maxWidth: 1280, margin: "0 auto", padding: "48px 32px 80px", textAlign: "center" }}>
        <h2 style={{ fontFamily: "Georgia, serif", fontSize: "clamp(40px, 5vw, 56px)", fontWeight: 400, letterSpacing: "-0.02em", margin: "0 0 12px" }}>Our Collection</h2>
        <p style={{ fontSize: 15, color: "#6b6560", margin: "0 0 28px" }}>Thoughtfully designed essentials for rest, movement and everyday living.</p>
        <div style={{ display: "flex", justifyContent: "center", gap: 8, flexWrap: "wrap", marginBottom: 36, borderBottom: "1px solid #e8e4dc", paddingBottom: 20 }}>
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => setCat(c)}
              style={{
                padding: "8px 18px",
                borderRadius: 20,
                border: cat === c ? "1px solid #d4cfc6" : "none",
                background: cat === c ? "#fff" : "transparent",
                color: "#3a3a3a",
                fontSize: 12,
                fontWeight: 500,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                cursor: "pointer",
              }}
            >
              {c}
            </button>
          ))}
        </div>

        {catalogueLoading ? (
          <div style={{ textAlign: "center", padding: 60, color: "#777" }}>
            Loading the Zayvi catalogue...
          </div>
        ) : catalogueError ? (
          <div style={{ textAlign: "center", padding: 60, color: "#9a3412" }}>
            {catalogueError}
          </div>
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 24, textAlign: "left" }}>
              {filtered.map((p) => (
                <ProductCard key={p.id} product={p} onView={(prod) => setQv(prod)} onAdd={addToCart} />
              ))}
            </div>

            {filtered.length === 0 && (
              <div style={{ textAlign: "center", padding: 60, color: "#aaa" }}>
                No products in this category yet.
              </div>
            )}
          </>
        )}
      </section>

      <Newsletter />
      <Footer onPage={setPage} onShopAll={() => { setCat("All"); scrollToGrid(); }} />

      <CartDrawer
        cart={cart}
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        onQty={updateQty}
        onRemove={removeFromCart}
        onCreateDraftOrder={createPreviewDraftOrder}
        verifiedSubtotal={verifiedSubtotal}
        pricingState={pricingState}
        marketCode={marketCode}
      />

      <QuickView product={qv} open={!!qv} onClose={() => setQv(null)} onAdd={addToCart} />

      {page && <PageModal pageKey={page} onClose={() => setPage(null)} />}

      {toast && (
        <div style={{ position: "fixed", bottom: 28, left: "50%", transform: "translateX(-50%)", background: "#111", color: "#fff", padding: "12px 24px", borderRadius: 40, fontSize: 13, fontWeight: 700, zIndex: 9999, boxShadow: "0 8px 28px rgba(0,0,0,.2)" }}>
          {toast}
        </div>
      )}
    </div>
  );
}
