"use client";

import { useState, type RefObject, type ReactNode } from "react";

const STORE_NAME = "ZAYVI";

type Props = {
  cartCount: number;
  onCartOpen: () => void;
  onShopAll: () => void;
  onCategory: (cat: string) => void;
  scrolled: boolean;
  market?: string;
  categories?: string[];
  onBestSellers?: () => void;
  bagButtonRef?: RefObject<HTMLButtonElement | null>;
  marketSelector?: ReactNode;
};

export default function Header({ cartCount, onCartOpen, onShopAll, onCategory, scrolled }: Props) {
  const [megaOn, setMegaOn] = useState(false);
  const cats = ["Travel", "Carry", "Recovery", "Daily", "Kitchen, Dining & Bar"];

  return (
    <nav
      style={{
        position: "sticky",
        top: 0,
        zIndex: 900,
        background: "rgba(255,255,255,.96)",
        backdropFilter: "blur(8px)",
        borderBottom: "1px solid #f0f0f0",
        boxShadow: scrolled ? "0 1px 12px rgba(0,0,0,.04)" : "none",
        transition: "box-shadow .2s",
      }}
    >
      <div
        style={{
          maxWidth: 1280,
          margin: "0 auto",
          padding: "0 28px",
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
            fontSize: 20,
            fontWeight: 700,
            letterSpacing: 1.2,
            color: "#111",
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
          {STORE_NAME}
        </div>

        <div
          style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, justifyContent: "center" }}
          onMouseLeave={() => setMegaOn(false)}
        >
          <div style={{ position: "relative" }} onMouseEnter={() => setMegaOn(true)}>
            <button
              onClick={onShopAll}
              style={{
                padding: "8px 16px",
                background: "none",
                border: "none",
                cursor: "pointer",
                fontSize: 13,
                fontWeight: 500,
                color: "#333",
                borderRadius: 6,
              }}
            >
              Shop all
            </button>
            {megaOn && (
              <div
                style={{
                  position: "absolute",
                  top: "100%",
                  left: "50%",
                  transform: "translateX(-50%)",
                  background: "#fff",
                  borderRadius: 12,
                  boxShadow: "0 16px 48px rgba(0,0,0,.1)",
                  border: "1px solid #f5f5f5",
                  padding: 16,
                  display: "grid",
                  gridTemplateColumns: "1fr",
                  gap: 4,
                  zIndex: 200,
                  marginTop: 6,
                  minWidth: 220,
                }}
              >
                {cats.map((c) => (
                  <button
                    key={c}
                    onClick={() => {
                      onCategory(c);
                      setMegaOn(false);
                    }}
                    style={{
                      textAlign: "left",
                      padding: "9px 12px",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      fontSize: 13,
                      color: "#444",
                      fontWeight: 500,
                      borderRadius: 6,
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "#f8f8f6")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button
            onClick={onCartOpen}
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 14px",
              borderRadius: 20,
              border: "1px solid #e8e8e8",
              background: "#fff",
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 600,
              color: "#111",
            }}
          >
            <span>Bag</span>
            <span
              style={{
                background: "#17251e",
                color: "#fff",
                fontSize: 11,
                fontWeight: 700,
                minWidth: 18,
                height: 18,
                borderRadius: 9,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "0 5px",
              }}
            >
              {cartCount}
            </span>
          </button>
        </div>
      </div>
    </nav>
  );
}
