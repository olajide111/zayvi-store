"use client";

import { useState } from "react";
import type { StorefrontProduct } from "@/lib/storefront-products";
import Link from "next/link";

const PRESERVE = new Set(["led", "usb", "usb-c", "hdmi", "4k", "8k", "rgb", "uv", "bpa", "bpa-free", "oz", "ml"]);

function smartCleanTitle(raw: string, max = 48): string {
  if (!raw) return "Untitled product";
  let t = raw
    .replace(/\b(wholesale|dropshipping|supplier|factory|oem|odm)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s\-\|]+|[\s\-\|]+$/g, "")
    .trim();

  // Drop repeated words while keeping order
  const seen = new Set<string>();
  const words = t.split(/\s+/).filter(w => {
    const key = w.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  t = words
    .map(w => {
      const lower = w.toLowerCase();
      if (PRESERVE.has(lower)) return w;
      if (/[A-Z]/.test(w) && /[a-z]/.test(w)) return w;
      if (/\d/.test(w) && /[A-Za-z]/.test(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(" ");

  if (t.length > max) t = t.slice(0, max - 1).trim() + "…";
  return t || "Untitled product";
}

function hasImage(url?: string | null): boolean {
  if (!url) return false;
  return url.startsWith("http") || url.startsWith("/") || url.startsWith("data:");
}

type Props = {
  product: StorefrontProduct;
  onView: (p: StorefrontProduct) => void;
  onAdd: (p: StorefrontProduct, qty?: number, color?: string, size?: string) => void;
};

export default function ProductCard({ product, onView, onAdd }: Props) {
  const [hov, setHov] = useState(false);
  const currency = product.currency || (product.marketCode === "NG" ? "NGN" : "GBP");
  const formattedPrice = new Intl.NumberFormat(
    product.marketCode === "NG" ? "en-NG" : "en-GB",
    {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "NGN" ? 0 : 2,
    }
  ).format(Number(product.price));

  const displayTitle = smartCleanTitle(product.name);
  const imageOk = hasImage(product.image);

  return (
    <div
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        background: "#fff",
        borderRadius: 12,
        overflow: "hidden",
        boxShadow: hov ? "0 12px 40px rgba(0,0,0,.1)" : "0 1px 4px rgba(0,0,0,.04)",
        transform: hov ? "translateY(-2px)" : "translateY(0)",
        transition: "all .25s ease",
      }}
    >
      <div style={{ background: "#f7f7f5", height: 260, position: "relative", overflow: "hidden" }}>
        {imageOk ? (
          <Link href={`/product/${product.id}`}>
            <img
              src={product.image}
              alt={displayTitle}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: hov ? "scale(1.04)" : "scale(1)",
                transition: "transform .4s ease",
                cursor: "pointer",
              }}
            />
          </Link>
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#aaa",
              fontSize: 13,
              background: "#f3f3f1",
            }}
          >
            Image unavailable
          </div>
        )}
        {hov && (
          <button
            onClick={() => onView(product)}
            style={{
              position: "absolute",
              bottom: 14,
              left: "50%",
              transform: "translateX(-50%)",
              background: "rgba(255,255,255,.96)",
              border: "none",
              borderRadius: 6,
              padding: "8px 16px",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              boxShadow: "0 4px 12px rgba(0,0,0,.1)",
            }}
          >
            Quick shop
          </button>
        )}
      </div>

      <div style={{ padding: "16px 16px 18px" }}>
        <div style={{ fontSize: 11, color: "#888", letterSpacing: 0.4, textTransform: "uppercase", marginBottom: 6 }}>
          {product.category}
        </div>
        <Link href={`/product/${product.id}`} style={{ textDecoration: "none" }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: "#111", marginBottom: 6, lineHeight: 1.35 }}>
            {displayTitle}
          </div>
        </Link>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>{formattedPrice}</div>
        <button
          title="Add this product to your bag"
          onClick={() => onAdd(product, 1, product.colors[0]?.name, product.sizes[0])}
          style={{
            width: "100%",
            background: "transparent",
            color: "#17251e",
            border: "1px solid #e5e5e5",
            borderRadius: 6,
            padding: "9px 14px",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Quick shop →
        </button>
      </div>
    </div>
  );
}
