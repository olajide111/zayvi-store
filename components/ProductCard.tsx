"use client";

import { useState } from "react";
import type { StorefrontProduct } from "@/lib/storefront-products";
import Link from "next/link";
import { cleanProductTitle, cleanProductDescription, hasValidImage } from "@/lib/product-cleaning";

const STORE_COLOR = "#16a34a";

type Props = {
  product: StorefrontProduct;
  onView: (p: StorefrontProduct) => void;
  onAdd: (p: StorefrontProduct, qty?: number, color?: string, size?: string) => void;
};

export default function ProductCard({ product, onView, onAdd }: Props) {
  const [hov, setHov] = useState(false);
  const [imgError, setImgError] = useState(false);

  const currency = product.currency || (product.marketCode === "NG" ? "NGN" : "GBP");
  const formattedPrice = new Intl.NumberFormat(
    product.marketCode === "NG" ? "en-NG" : "en-GB",
    {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "NGN" ? 0 : 2,
    }
  ).format(Number(product.price));

  const displayTitle = cleanProductTitle(product.name);
  const shortDesc = cleanProductDescription(product.desc || product.longDesc, 90);
  const showImage = hasValidImage(product.image) && !imgError;

  return (
    <div
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{
        background: "#fff",
        borderRadius: 16,
        overflow: "hidden",
        boxShadow: hov ? "0 16px 48px rgba(0,0,0,.12)" : "0 2px 8px rgba(0,0,0,.05)",
        transform: hov ? "translateY(-4px)" : "translateY(0)",
        transition: "all .2s ease",
      }}
    >
      <div style={{ background: "#f7f7f5", height: 240, position: "relative", overflow: "hidden" }}>
        <Link href={`/product/${product.id}`}>
          {showImage ? (
            <img
              src={product.image}
              alt={displayTitle}
              onError={() => setImgError(true)}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: hov ? "scale(1.06)" : "scale(1)",
                transition: "transform .35s ease",
                cursor: "pointer",
              }}
            />
          ) : (
            <div
              style={{
                width: "100%",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                color: "#999",
                background: "#f0f0ee",
                fontSize: 13,
                fontWeight: 500,
                textAlign: "center",
                padding: 16,
              }}
            >
              <div style={{ fontSize: 32, marginBottom: 8 }}>{product.emoji || "📦"}</div>
              <div>Image coming soon</div>
              <div style={{ fontSize: 11, marginTop: 4, opacity: 0.7 }}>{product.category || "Product"}</div>
            </div>
          )}
        </Link>
        {false && product.badge && (
          <span style={{ position: "absolute", top: 12, left: 12, background: "#111", color: "#fff", fontSize: 11, fontWeight: 700, padding: "4px 10px", borderRadius: 20 }}>
            {product.badge}
          </span>
        )}
        {hov && (
          <button
            onClick={() => onView(product)}
            style={{
              position: "absolute",
              bottom: 14,
              left: "50%",
              transform: "translateX(-50%)",
              background: "rgba(255,255,255,.95)",
              border: "none",
              borderRadius: 8,
              padding: "8px 18px",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: "0 4px 16px rgba(0,0,0,.12)",
            }}
          >
            Quick View
          </button>
        )}
      </div>

      <div style={{ padding: "16px 16px 18px" }}>
        <Link href={`/product/${product.id}`} style={{ textDecoration: "none" }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: "#111", marginBottom: 4, lineHeight: 1.3 }}>
            {displayTitle}
          </div>
        </Link>
        {shortDesc && (
          <p style={{ fontSize: 12, color: "#666", marginBottom: 8, lineHeight: 1.4 }}>
            {shortDesc}
          </p>
        )}
        <p style={{ fontSize: 11, color: "#999", marginBottom: 8 }}>Preview catalogue · Not yet available to purchase</p>
        <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 12 }}>{formattedPrice}</div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontSize: 12, color: "#777" }}>
            Preview {product.marketCode === "NG" ? "NG" : "GB"} price
          </div>
          <button
            title="Add this product to your Preview cart"
            onClick={() => onAdd(product, 1, product.colors[0]?.name, product.sizes[0])}
            style={{
              background: "#17251e",
              color: "#fff",
              border: "none",
              borderRadius: 8,
              padding: "8px 14px",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Add to cart
          </button>
        </div>
      </div>
    </div>
  );
}
