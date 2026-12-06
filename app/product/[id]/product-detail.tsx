"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import SizePicker from "@/components/SizePicker";
import ProductGallery from "@/components/ProductGallery";
import CartDrawer from "@/components/CartDrawer";
import { useStorefrontBasket } from "@/hooks/useStorefrontBasket";
import { marketPath } from "@/lib/storefront-market";
import { formatDescription } from "@/lib/storefront-description";
import { cleanProductTitle } from "@/lib/product-cleaning";
import type { ContentMarket } from "@/lib/storefront-content";
import type {
  StorefrontProduct,
  StorefrontProductsResponse,
} from "@/lib/storefront-products";

const STORE_COLOR = "#16a34a";

export default function ProductDetails({ id, market }: { id: string; market: ContentMarket }) {
  const shopHref = marketPath("/", market);
  const currency = market === "NG" ? "NGN" : "GBP";
  const [product, setProduct] = useState<StorefrontProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [qty, setQty] = useState(1);
  const [colorIdx, setColorIdx] = useState(0);
  const [sizeIdx, setSizeIdx] = useState(0);
  const [added, setAdded] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const basket = useStorefrontBasket(market);

  useEffect(() => {
    let cancelled = false;

    async function loadProduct() {
      try {
        const response = await fetch(`/api/storefront/products?market=${market}`, {
          cache: "no-store",
        });
        const payload = (await response.json()) as StorefrontProductsResponse & {
          error?: string;
        };

        if (!response.ok) {
          throw new Error(payload.error || "Unable to load product.");
        }

        const found = payload.products.find((item) => item.id === id) || null;

        if (!cancelled) {
          setProduct(found);
          setError(found ? "" : "Product not found.");
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to load product.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    if (id) loadProduct();

    return () => {
      cancelled = true;
    };
  }, [id, market]);

  const addToPreviewCart = () => {
    if (!product || !basket.cartHydrated) return;
    basket.addToCart(product, qty, product.colors[colorIdx]?.name, product.sizes[sizeIdx]);
    setAdded(true);
  };

  if (loading) {
    return (
      <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#777" }}>
        Loading product...
      </div>
    );
  }

  if (error || !product) {
    return (
      <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 16 }}>
        <h1 style={{ fontSize: 24, fontWeight: 800 }}>{error || "Product not found"}</h1>
        <Link href={shopHref} style={{ color: STORE_COLOR, fontWeight: 600 }}>← Back to shop</Link>
      </div>
    );
  }

  const displayTitle = cleanProductTitle(product.name);

  return (
    <div style={{ minHeight: "100vh", background: "#f8f8f6", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      <div style={{ background: "#111", color: "#fff", textAlign: "center", padding: "10px 16px", fontSize: 12 }}>
        ZAYVI STORE PREVIEW · Product data loaded from PostgreSQL
      </div>

      <header style={{ background: "#fff", borderBottom: "1px solid #eee", padding: "16px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Link href={shopHref} style={{ fontSize: 22, fontWeight: 900, color: "#111", textDecoration: "none" }}>
          ZAYVI<span style={{ color: STORE_COLOR }}>.</span>
        </Link>
        <div className="flex flex-wrap items-center justify-end gap-x-4">
          <Link href={shopHref} className="inline-flex min-h-11 items-center text-sm">Continue shopping</Link>
          <button type="button" className="min-h-11 px-2 text-sm font-semibold" onClick={() => setCartOpen(true)}>
            View basket ({basket.cartCount})
          </button>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1100px] gap-6 px-4 py-6 sm:grid-cols-2 sm:gap-12 sm:px-6 sm:py-10">
        <ProductGallery key={product.id} image={product.image} images={product.images} name={displayTitle}/>


        <div>
          <div style={{ fontSize: 12, color: "#777", marginBottom: 8 }}>{product.category}</div>
          <h1 style={{ fontSize: 28, fontWeight: 800, color: "#111", marginBottom: 8, lineHeight: 1.2 }}>{displayTitle}</h1>
          <div style={{ fontSize: 26, fontWeight: 800, color: "#111", marginBottom: 8 }}>{new Intl.NumberFormat(market === "NG" ? "en-NG" : "en-GB", { style: "currency", currency }).format(product.price)}</div>
          <p style={{ fontSize: 12, color: "#777", marginBottom: 20 }}>
            Preview price · Delivery is calculated in your basket
          </p>
          {(() => {
            const d = formatDescription(product.longDesc || product.desc);
            const structured = d.points.length > 0 || d.specs.length > 0;
            if (!structured) {
              return <p style={{ fontSize: 15, color: "#555", lineHeight: 1.7, marginBottom: 24 }}>{d.raw}</p>;
            }
            return (
              <div style={{ marginBottom: 24, color: "#555", fontSize: 14, lineHeight: 1.7 }}>
                {d.intro && <p style={{ margin: "0 0 12px" }}>{d.intro}</p>}
                {d.points.length > 0 && (
                  <ul style={{ margin: "0 0 16px", paddingLeft: 20, listStyle: "disc" }}>
                    {d.points.map((point) => <li key={point}>{point}</li>)}
                  </ul>
                )}
                {d.specs.length > 0 && (
                  <>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#111", marginBottom: 6 }}>Specifications</div>
                    <dl style={{ margin: "0 0 16px", display: "grid", gridTemplateColumns: "minmax(110px, 38%) 1fr", gap: "4px 12px" }}>
                      {d.specs.map((spec) => (
                        <div key={spec.label} style={{ display: "contents" }}>
                          <dt style={{ fontWeight: 600, color: "#111" }}>{spec.label}</dt>
                          <dd style={{ margin: 0 }}>{spec.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </>
                )}
                {d.box && (
                  <>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#111", marginBottom: 6 }}>In the box</div>
                    <p style={{ margin: 0 }}>{d.box}</p>
                  </>
                )}
              </div>
            );
          })()}

          {product.colors.length > 0 && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Colour: {product.colors[colorIdx]?.name}</div>
              <div style={{ display: "flex", gap: 10 }}>
                {product.colors.map((colour, index) => (
                  <button
                    key={colour.name}
                    aria-label={colour.name}
                    aria-pressed={colorIdx === index}
                    onClick={() => { setColorIdx(index); setAdded(false); }}
                    title={colour.name}
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: "50%",
                      background: colour.hex,
                      border: colorIdx === index ? "2px solid #111" : "2px solid transparent",
                      outline: colorIdx === index ? "2px solid #111" : "none",
                      outlineOffset: 2,
                      cursor: "pointer",
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {product.sizes.length > 0 && (
            <SizePicker sizes={product.sizes} selected={product.sizes[sizeIdx]} onSelect={(_, index) => { setSizeIdx(index); setAdded(false); }} />
          )}

          <div style={{ display: "flex", gap: 12, marginBottom: 28, alignItems: "center" }}>
            <div style={{ display: "flex", border: "1px solid #ddd", borderRadius: 10, overflow: "hidden" }}>
              <button aria-label="Decrease quantity" disabled={qty === 1} onClick={() => { setQty(qty - 1); setAdded(false); }} style={{ width: 40, height: 44, border: "none", background: "#fafafa", cursor: "pointer", fontSize: 18 }}>−</button>
              <span style={{ width: 44, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700 }}>{qty}</span>
              <button aria-label="Increase quantity" disabled={qty === 20} onClick={() => { setQty(qty + 1); setAdded(false); }} style={{ width: 40, height: 44, border: "none", background: "#fafafa", cursor: "pointer", fontSize: 18 }}>+</button>
            </div>
            <button
              disabled={!basket.cartHydrated}
              onClick={addToPreviewCart}
              style={{
                flex: 1,
                background: "#17251e",
                color: "#fff",
                border: "none",
                borderRadius: 12,
                padding: "14px 24px",
                fontSize: 15,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Add to basket
            </button>
          </div>

          <p role="status" className="mb-4 text-sm">{added ? "Added to your basket." : ""}</p>

          {product.features.length > 0 && (
          <div style={{ background: "#fff", borderRadius: 16, padding: 20, border: "1px solid #eee" }}>
            <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 12 }}>Key features</div>
            <ul style={{ margin: 0, paddingLeft: 18, color: "#555", fontSize: 14, lineHeight: 1.8 }}>
              {product.features.map((feature) => (
                <li key={feature}>{feature}</li>
              ))}
            </ul>
          </div>
          )}

          <div style={{ marginTop: 20, fontSize: 13, color: "#888" }}>
            {product.availabilityStatus === "available" ? (
              <span style={{ display: "inline-block", background: "#dcfce7", color: "#166534", borderRadius: 999, padding: "4px 12px", fontWeight: 700 }}>In stock</span>
            ) : (
              <>Availability: {product.availabilityStatus.replaceAll("_", " ")}.</>
            )}
          </div>
        </div>
      </div>

      <CartDrawer
        cart={basket.cart}
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        onQty={basket.updateQty}
        onRemove={basket.removeFromCart}
        onCreateDraftOrder={basket.createPreviewDraftOrder}
        verifiedSubtotal={basket.verifiedSubtotal}
        pricingState={basket.pricingState}
        pricingIssue={basket.pricingIssue}
        onRetryPricing={basket.retryPricing}
        marketCode={market}
      />

      <style>{`
        @media (max-width: 768px) {
          div[style*="grid-template-columns: 1fr 1fr"] {
            grid-template-columns: 1fr !important;
            gap: 24px !important;
          }
        }
      `}</style>
    </div>
  );
}
