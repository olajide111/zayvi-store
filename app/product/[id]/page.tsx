"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import type {
  StorefrontProduct,
  StorefrontProductsResponse,
} from "@/lib/storefront-products";

const CART_STORAGE_KEY = "zayvi-cart-v2";

function cleanTitle(raw: string, max = 70): string {
  if (!raw) return "Untitled product";
  let t = raw.trim()
    .replace(/\b(wholesale|dropshipping|supplier|factory|oem|odm)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s\-\|]+|[\s\-\|]+$/g, "")
    .trim();
  t = t.toLowerCase().split(" ").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  if (t.length > max) t = t.slice(0, max - 1).trim() + "…";
  return t || "Untitled product";
}

function cleanDesc(raw: string | null | undefined, max = 180): string {
  if (!raw) return "";
  let d = raw.trim().replace(/\s{2,}/g, " ").replace(/<[^>]*>/g, "");
  if (d.length > max) d = d.slice(0, max - 1).trim() + "…";
  return d;
}

function hasImage(url?: string | null): boolean {
  if (!url) return false;
  return url.startsWith("http") || url.startsWith("/") || url.startsWith("data:");
}

export default function ProductPage() {
  const params = useParams<{ id: string }>();
  const id = String(params?.id || "");
  const [product, setProduct] = useState<StorefrontProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [qty, setQty] = useState(1);
  const [colorIdx, setColorIdx] = useState(0);
  const [sizeIdx, setSizeIdx] = useState(0);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadProduct() {
      try {
        const response = await fetch("/api/storefront/products", {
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
  }, [id]);

  const addToPreviewCart = () => {
    if (!product) return;

    try {
      const raw = window.localStorage.getItem(CART_STORAGE_KEY);
      const existing = raw ? JSON.parse(raw) : [];
      const cart = Array.isArray(existing) ? existing : [];
      const selectedColor = product.colors[colorIdx]?.name;
      const match = cart.find(
        (item: any) =>
          item?.id === product.id && item?.selectedColor === selectedColor && item?.selectedSize === product.sizes[sizeIdx]
      );

      if (match) {
        match.qty = Math.min(20, Number(match.qty || 0) + qty);
        match.price = product.price;
        match.name = product.name;
        match.image = product.image;
        match.emoji = product.emoji;
      } else {
        cart.push({
          id: product.id,
          image: product.image,
          name: product.name,
          emoji: product.emoji,
          price: product.price,
          qty,
          selectedColor,
          selectedSize: product.sizes[sizeIdx],
        });
      }

      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1800);
    } catch {
      setAdded(false);
    }
  };

  if (loading) {
    return (
      <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#888" }}>
        Loading product…
      </div>
    );
  }

  if (error || !product) {
    return (
      <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 16 }}>
        <h1 style={{ fontSize: 22, fontWeight: 600 }}>{error || "Product not found"}</h1>
        <Link href="/" style={{ color: "#17251e", fontWeight: 600, textDecoration: "none" }}>← Back to shop</Link>
      </div>
    );
  }

  const displayTitle = cleanTitle(product.name);
  const displayDesc = cleanDesc(product.longDesc || product.desc);
  const imageOk = hasImage(product.image);
  const currency = product.currency || (product.marketCode === "NG" ? "NGN" : "GBP");
  const formattedPrice = new Intl.NumberFormat(
    product.marketCode === "NG" ? "en-NG" : "en-GB",
    { style: "currency", currency, maximumFractionDigits: currency === "NGN" ? 0 : 2 }
  ).format(Number(product.price));

  return (
    <div style={{ minHeight: "100vh", background: "#f8f8f6", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      <div style={{ background: "#111", color: "#fff", textAlign: "center", padding: "10px 16px", fontSize: 12 }}>
        ZAYVI STORE PREVIEW · Product range and market availability are being verified
      </div>

      <header style={{ background: "#fff", borderBottom: "1px solid #f0f0f0", padding: "16px 28px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Link href="/" style={{ fontSize: 18, fontWeight: 700, letterSpacing: 1.2, color: "#111", textDecoration: "none" }}>
          ZAYVI
        </Link>
        <Link href="/" style={{ fontSize: 14, color: "#555", textDecoration: "none" }}>← Continue shopping</Link>
      </header>

      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "48px 28px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 56 }}>
        <div style={{ background: "#fff", borderRadius: 12, overflow: "hidden", aspectRatio: "1", boxShadow: "0 2px 16px rgba(0,0,0,.04)" }}>
          {imageOk ? (
            <img src={product.image} alt={displayTitle} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#aaa", fontSize: 14, background: "#f3f3f1" }}>
              Image unavailable
            </div>
          )}
        </div>

        <div>
          <div style={{ fontSize: 11, color: "#888", letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 10 }}>
            {product.category}
          </div>
          <h1 style={{ fontSize: 28, fontWeight: 700, color: "#111", marginBottom: 12, lineHeight: 1.25 }}>
            {displayTitle}
          </h1>
          <div style={{ fontSize: 24, fontWeight: 700, color: "#111", marginBottom: 8 }}>{formattedPrice}</div>
          <p style={{ fontSize: 12, color: "#888", marginBottom: 20 }}>
            Preview {product.marketCode === "NG" ? "NG" : "GB"} price · Purchasing is not enabled yet
          </p>
          {displayDesc && (
            <p style={{ fontSize: 15, color: "#555", lineHeight: 1.65, marginBottom: 28 }}>
              {displayDesc}
            </p>
          )}

          {product.colors.length > 0 && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Colour: {product.colors[colorIdx]?.name}</div>
              <div style={{ display: "flex", gap: 10 }}>
                {product.colors.map((colour, index) => (
                  <button
                    key={colour.name}
                    onClick={() => setColorIdx(index)}
                    title={colour.name}
                    style={{
                      width: 30,
                      height: 30,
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
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Size</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {product.sizes.map((size, index) => (
                  <button
                    key={size}
                    onClick={() => setSizeIdx(index)}
                    style={{
                      padding: "8px 16px",
                      borderRadius: 6,
                      border: sizeIdx === index ? "2px solid #17251e" : "1px solid #e5e5e5",
                      background: sizeIdx === index ? "#f8f8f6" : "#fff",
                      fontWeight: 600,
                      fontSize: 13,
                      cursor: "pointer",
                    }}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 12, marginBottom: 28, alignItems: "center" }}>
            <div style={{ display: "flex", border: "1px solid #e5e5e5", borderRadius: 8, overflow: "hidden" }}>
              <button onClick={() => setQty(Math.max(1, qty - 1))} style={{ width: 40, height: 44, border: "none", background: "#fafafa", cursor: "pointer", fontSize: 16 }}>−</button>
              <span style={{ width: 44, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600 }}>{qty}</span>
              <button onClick={() => setQty(Math.min(20, qty + 1))} style={{ width: 40, height: 44, border: "none", background: "#fafafa", cursor: "pointer", fontSize: 16 }}>+</button>
            </div>
            <button
              onClick={addToPreviewCart}
              style={{
                flex: 1,
                background: "#17251e",
                color: "#fff",
                border: "none",
                borderRadius: 8,
                padding: "14px 24px",
                fontSize: 14,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {added ? "Added to bag" : "Add to bag"}
            </button>
          </div>

          {product.features.length > 0 && (
            <div style={{ background: "#fff", borderRadius: 12, padding: 20, border: "1px solid #f0f0f0" }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Details</div>
              <ul style={{ margin: 0, paddingLeft: 18, color: "#555", fontSize: 14, lineHeight: 1.7 }}>
                {product.features.map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
            </div>
          )}

          <div style={{ marginTop: 20, fontSize: 13, color: "#888" }}>
            {product.availabilityStatus.replaceAll("_", " ")}. Delivery and returns will be shown before checkout is enabled.
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 768px) {
          div[style*="grid-template-columns: 1fr 1fr"] {
            grid-template-columns: 1fr !important;
            gap: 32px !important;
          }
        }
      `}</style>
    </div>
  );
}
