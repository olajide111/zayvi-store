"use client";

import type { CSSProperties } from "react";

type Props = {
  cartCount: number;
  onCartOpen: () => void;
  onShopAll: () => void;
  onCategory: (cat: string) => void;
  scrolled: boolean;
};

export default function Header({ cartCount, onCartOpen, onShopAll, scrolled }: Props) {
  return (
    <nav
      style={{
        position: "sticky",
        top: 0,
        zIndex: 900,
        background: "rgba(255,255,255,0.96)",
        backdropFilter: "blur(8px)",
        borderBottom: "1px solid #eee",
        boxShadow: scrolled ? "0 1px 12px rgba(0,0,0,.04)" : "none",
      }}
    >
      <div
        style={{
          maxWidth: 1400,
          margin: "0 auto",
          padding: "0 32px",
          height: 68,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 24,
        }}
      >
        <div
          onClick={onShopAll}
          style={{
            fontFamily: "Georgia, serif",
            fontSize: 22,
            fontWeight: 500,
            letterSpacing: "-0.02em",
            color: "#0f1f18",
            cursor: "pointer",
          }}
        >
          ZAYVI
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 500 }}>
          <button type="button" onClick={onShopAll} style={navBtn}>Shop</button>
          <button type="button" onClick={onShopAll} style={navBtn}>Collections</button>
          <button type="button" onClick={onShopAll} style={navBtn}>About</button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button type="button" aria-label="Search" style={iconBtn}>⌕</button>
          <button type="button" onClick={onCartOpen} aria-label="Bag" style={iconBtn}>
            🛍{cartCount > 0 && <span style={badge}>{cartCount}</span>}
          </button>
        </div>
      </div>
    </nav>
  );
}

const navBtn: CSSProperties = {
  background: "none",
  border: "none",
  padding: "8px 14px",
  cursor: "pointer",
  fontSize: 14,
  fontWeight: 500,
  color: "#0f1f18",
  borderRadius: 6,
};

const iconBtn: CSSProperties = {
  background: "none",
  border: "none",
  width: 40,
  height: 40,
  borderRadius: "50%",
  cursor: "pointer",
  fontSize: 18,
  position: "relative",
};

const badge: CSSProperties = {
  position: "absolute",
  top: 2,
  right: 2,
  minWidth: 16,
  height: 16,
  borderRadius: 8,
  background: "#0f1f18",
  color: "#fff",
  fontSize: 10,
  fontWeight: 600,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};
