"use client";

import type { CSSProperties } from "react";

type Props = {
  onPage: (key: string) => void;
  onShopAll: () => void;
};

export default function Footer({ onPage, onShopAll }: Props) {
  return (
    <footer style={{ background: "#0c1210", color: "#e8ebe9", padding: "64px 32px 32px", marginTop: 48 }}>
      <div style={{ maxWidth: 1200, margin: "0 auto", display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr 1fr", gap: 48 }}>
        <div>
          <div style={{ fontFamily: "Georgia, serif", fontSize: 28, fontWeight: 500, letterSpacing: "-0.02em", marginBottom: 12 }}>
            ZAYVI
          </div>
          <p style={{ fontSize: 14, lineHeight: 1.7, color: "#a8b0ac", maxWidth: 280 }}>
            Everyday essentials, considered. Useful pieces for real life.
          </p>
        </div>
        <div>
          <div style={heading}>Shop</div>
          <button type="button" onClick={onShopAll} style={link}>All products</button>
          <button type="button" onClick={onShopAll} style={link}>Collections</button>
          <button type="button" onClick={onShopAll} style={link}>New arrivals</button>
        </div>
        <div>
          <div style={heading}>Help</div>
          <button type="button" onClick={() => onPage("shipping")} style={link}>Shipping</button>
          <button type="button" onClick={() => onPage("returns")} style={link}>Returns</button>
          <button type="button" onClick={() => onPage("faqs")} style={link}>FAQs</button>
          <button type="button" onClick={() => onPage("contact")} style={link}>Contact</button>
        </div>
        <div>
          <div style={heading}>Company</div>
          <button type="button" onClick={() => onPage("about")} style={link}>About</button>
          <button type="button" onClick={() => onPage("privacy")} style={link}>Privacy</button>
          <button type="button" onClick={() => onPage("affiliate")} style={link}>Affiliate</button>
        </div>
      </div>
      <div style={{ maxWidth: 1200, margin: "48px auto 0", paddingTop: 24, borderTop: "1px solid #2a3330", fontSize: 12, color: "#7a8480", display: "flex", justifyContent: "space-between" }}>
        <span>© {new Date().getFullYear()} ZAYVI</span>
        <span>Preview store</span>
      </div>
    </footer>
  );
}

const heading: CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: "#c5ccc8",
  marginBottom: 16,
};

const link: CSSProperties = {
  display: "block",
  background: "none",
  border: "none",
  padding: "6px 0",
  fontSize: 14,
  color: "#d0d6d3",
  cursor: "pointer",
  textAlign: "left",
};
