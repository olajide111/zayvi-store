"use client";

import { useState, useEffect } from "react";
import type { StorefrontProduct } from "@/lib/storefront-products";
import Link from "next/link";

const PRESERVE = new Set(["led", "usb", "usb-c", "hdmi", "4k", "8k", "rgb", "uv", "bpa", "bpa-free", "oz", "ml"]);

function smartCleanTitle(raw: string, max = 60): string {
  if (!raw) return "Untitled product";
  let t = raw
    .replace(/\b(wholesale|dropshipping|supplier|factory|oem|odm)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s\-\|]+|[\s\-\|]+$/g, "")
    .trim();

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

function cleanDesc(raw?: string | null, max = 160): string {
  if (!raw) return "";
  let d = raw.trim().replace(/\s{2,}/g, " ").replace(/<[^>]*>/g, "");
  if (d.length > max) d = d.slice(0, max - 1).trim() + "…";
  return d;
}

type Props = {
  product: StorefrontProduct | null;
  open: boolean;
  onClose: () => void;
  onAdd: (p: StorefrontProduct, qty: number, color?: string, size?: string) => void;
};

export default function QuickView({ product, open, onClose, onAdd }: Props) {
  const [qty, setQty] = useState(1);
  const [col, setCol] = useState(0);
  const [sizeIdx, setSizeIdx] = useState(0);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    if (open) {
      setQty(1);
      setCol(0);
      setSizeIdx(0);
      setAdded(false);
    }
  }, [open, product]);

  if (!product) return null;

  const displayTitle = smartCleanTitle(product.name);
  const displayDesc = cleanDesc(product.desc);

  const handleAdd = () => {
    onAdd(product, Math.min(20, qty), product.colors[col]?.name, product.sizes[sizeIdx]);
    setAdded(true);
    setTimeout(() => setAdded(false), 1800);
  };

  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,.45)",
          zIndex: 1200,
          opacity: open ? 1 : 0,
          pointerEvents: open ? "all" : "none",
          transition: "opacity .3s",
          backdropFilter: "blur(4px)",
        }}
      />
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 1201,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          pointerEvents: open ? "all" : "none",
        }}
      >
        <div
          style={{
            background: "#fff",
            borderRadius: 16,
            width: "100%",
            maxWidth: 880,
            maxHeight: "90vh",
            overflowY: "auto",
            boxShadow: "0 24px 64px rgba(0,0,0,.15)",
            transform: open ? "scale(1)" : "scale(.97)",
            opacity: open ? 1 : 0,
            transition: "all .3s ease",
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
          }}
        >
          <div style={{ background: "#f7f7f5", minHeight: 380 }}>
            {product.image ? (
              <img
                src={product.image}
                alt={displayTitle}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#aaa" }}>
                Image unavailable
              </div>
            )}
          </div>

          <div style={{ padding: 32, display: "flex", flexDirection: "column" }}>
            <button
              onClick={onClose}
              style={{
                alignSelf: "flex-end",
                width: 32,
                height: 32,
                borderRadius: "50%",
                border: "1px solid #eee",
                background: "#fafafa",
                cursor: "pointer",
                marginBottom: 12,
                fontSize: 14,
              }}
            >
              ✕
            </button>
            <div style={{ fontSize: 12, color: "#888", letterSpacing: 0.5, textTransform: "uppercase", marginBottom: 8 }}>
              {product.category}
            </div>
            <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8, lineHeight: 1.3 }}>{displayTitle}</h2>
            <p style={{ fontSize: 12, color: "#888", marginBottom: 14 }}>Preview catalogue</p>
            {displayDesc && (
              <p style={{ fontSize: 14, color: "#555", lineHeight: 1.6, marginBottom: 20 }}>{displayDesc}</p>
            )}

            {product.colors.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>Colour</div>
                <div style={{ display: "flex", gap: 8 }}>
                  {product.colors.map((c, i) => (
                    <button
                      key={c.name}
                      onClick={() => setCol(i)}
                      title={c.name}
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: "50%",
                        background: c.hex,
                        border: col === i ? "2px solid #111" : "2px solid transparent",
                        outline: col === i ? "2px solid #111" : "none",
                        outlineOffset: 2,
                        cursor: "pointer",
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            {product.sizes.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>Size</div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {product.sizes.map((size, i) => (
                    <button
                      key={size}
                      onClick={() => setSizeIdx(i)}
                      style={{
                        padding: "7px 14px",
                        borderRadius: 6,
                        border: sizeIdx === i ? "1.5px solid #17251e" : "1px solid #e5e5e5",
                        background: sizeIdx === i ? "#f8f8f6" : "#fff",
                        fontSize: 12,
                        fontWeight: 500,
                        cursor: "pointer",
                      }}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: "flex", gap: 10, marginTop: "auto" }}>
              <div style={{ display: "flex", border: "1px solid #e5e5e5", borderRadius: 8 }}>
                <button onClick={() => setQty(Math.max(1, qty - 1))} style={{ width: 36, height: 40, border: "none", background: "none", cursor: "pointer" }}>−</button>
                <span style={{ width: 36, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600 }}>{qty}</span>
                <button onClick={() => setQty(Math.min(20, qty + 1))} style={{ width: 36, height: 40, border: "none", background: "none", cursor: "pointer" }}>+</button>
              </div>
              <button
                onClick={handleAdd}
                style={{
                  flex: 1,
                  background: "#17251e",
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  fontWeight: 600,
                  cursor: "pointer",
                  fontSize: 14,
                }}
              >
                {added ? "Added" : "Add to bag"}
              </button>
            </div>

            <Link
              href={`/product/${product.id}`}
              onClick={onClose}
              style={{
                marginTop: 16,
                textAlign: "center",
                fontSize: 13,
                color: "#17251e",
                fontWeight: 500,
                textDecoration: "none",
              }}
            >
              View full details →
            </Link>
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 640px) {
          div[style*="grid-template-columns: 1fr 1fr"] {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </>
  );
}
