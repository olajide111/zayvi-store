"use client";

import { useState } from "react";

export type CartItem = {
  id: string;
  image: string;
  name: string;
  emoji: string;
  price: number;
  qty: number;
  selectedColor?: string;
  selectedSize?: string;
};

type Props = {
  cart: CartItem[];
  open: boolean;
  onClose: () => void;
  onQty: (id: string, color: string | undefined, size: string | undefined, d: number) => void;
  onRemove: (id: string, color: string | undefined, size: string | undefined) => void;
  onCreateDraftOrder: (details: {
    customerName: string;
    customerEmail: string;
    phone?: string;
  }) => Promise<{ orderNumber: string; orderId?: string }>;
  verifiedSubtotal: number | null;
  pricingState: "idle" | "checking" | "verified" | "error";
  pricingIssue?: string | null;
  onRetryPricing?: () => void;
  marketCode: "GB" | "NG";
};

function cleanTitle(raw: string, max = 50): string {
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

export default function CartDrawer({
  cart,
  open,
  onClose,
  onQty,
  onRemove,
  onCreateDraftOrder,
  verifiedSubtotal,
  pricingState,
  marketCode,
}: Props) {
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [draftState, setDraftState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [draftMessage, setDraftMessage] = useState("");

  const browserSubtotal = cart.reduce((a, i) => a + i.price * i.qty, 0);
  const currency = marketCode === "NG" ? "NGN" : "GBP";
  const formatMoney = (value: number) =>
    new Intl.NumberFormat(marketCode === "NG" ? "en-NG" : "en-GB", {
      style: "currency",
      currency,
      maximumFractionDigits: marketCode === "NG" ? 0 : 2,
    }).format(value);
  const sub = verifiedSubtotal ?? browserSubtotal;
  const cnt = cart.reduce((a, i) => a + i.qty, 0);

  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,.4)",
          zIndex: 1100,
          opacity: open ? 1 : 0,
          pointerEvents: open ? "all" : "none",
          transition: "opacity .3s",
        }}
      />
      <div
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          width: 420,
          maxWidth: "100%",
          background: "#fff",
          zIndex: 1101,
          display: "flex",
          flexDirection: "column",
          transform: open ? "translateX(0)" : "translateX(100%)",
          transition: "transform .35s cubic-bezier(.4,0,.2,1)",
          boxShadow: "-8px 0 40px rgba(0,0,0,.1)",
        }}
      >
        <div style={{ padding: "24px 28px", borderBottom: "1px solid #f5f5f5", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "#111" }}>Your bag</div>
            <div style={{ fontSize: 12, color: "#888", marginTop: 2 }}>
              {cnt} item{cnt !== 1 ? "s" : ""}
            </div>
          </div>
          <button
            onClick={onClose}
            style={{ width: 32, height: 32, borderRadius: "50%", border: "1px solid #eee", background: "#fafafa", cursor: "pointer", fontSize: 14 }}
          >
            ✕
          </button>
        </div>

        <div style={{ padding: "12px 28px", background: "#fafafa", borderBottom: "1px solid #f5f5f5" }}>
          <div style={{ fontSize: 12, color: "#666" }}>
            Preview · {marketCode === "NG" ? "Nigeria · NGN" : "United Kingdom · GBP"}
          </div>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "20px 28px" }}>
          {cart.length === 0 ? (
            <div style={{ textAlign: "center", padding: "80px 0" }}>
              <div style={{ fontSize: 15, color: "#888" }}>Your bag is empty</div>
            </div>
          ) : (
            cart.map((item) => {
              const displayName = cleanTitle(item.name);
              return (
                <div
                  key={`${item.id}-${item.selectedColor || ""}-${item.selectedSize || ""}`}
                  style={{ display: "flex", gap: 16, paddingBottom: 20, marginBottom: 20, borderBottom: "1px solid #f5f5f5" }}
                >
                  <div style={{ width: 72, height: 72, background: "#f7f7f5", borderRadius: 8, overflow: "hidden", flexShrink: 0 }}>
                    {item.image ? (
                      <img src={item.image} alt={displayName} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    ) : (
                      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, color: "#ccc" }}>
                        —
                      </div>
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: "#111", lineHeight: 1.3 }}>
                      {displayName}
                    </div>
                    {(item.selectedColor || item.selectedSize) && (
                      <div style={{ fontSize: 12, color: "#888", marginTop: 4 }}>
                        {[item.selectedColor, item.selectedSize].filter(Boolean).join(" · ")}
                      </div>
                    )}
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 10 }}>
                      <div style={{ display: "flex", border: "1px solid #e8e8e8", borderRadius: 6 }}>
                        <button onClick={() => onQty(item.id, item.selectedColor, item.selectedSize, -1)} style={{ width: 28, height: 28, background: "none", border: "none", cursor: "pointer", fontSize: 14 }}>−</button>
                        <span style={{ width: 28, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 600 }}>{item.qty}</span>
                        <button onClick={() => onQty(item.id, item.selectedColor, item.selectedSize, 1)} style={{ width: 28, height: 28, background: "none", border: "none", cursor: "pointer", fontSize: 14 }}>+</button>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: 14, fontWeight: 700 }}>{formatMoney(item.price * item.qty)}</div>
                        <button onClick={() => onRemove(item.id, item.selectedColor, item.selectedSize)} style={{ fontSize: 11, color: "#aaa", background: "none", border: "none", cursor: "pointer", marginTop: 2 }}>
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {cart.length > 0 && (
          <div style={{ padding: 28, borderTop: "1px solid #f5f5f5" }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 20, fontSize: 16, fontWeight: 700 }}>
              <span>Subtotal</span>
              <span>{formatMoney(sub)}</span>
            </div>

            <div style={{ marginBottom: 12, textAlign: "center", fontSize: 11, color: pricingState === "verified" ? "#15803d" : pricingState === "error" ? "#b45309" : "#888" }}>
              {pricingState === "verified"
                ? "Prices verified"
                : pricingState === "checking"
                  ? "Checking prices…"
                  : pricingState === "error"
                    ? "Price check unavailable"
                    : "Preview bag"}
            </div>
            <div style={{ display: "grid", gap: 10 }}>
              <input
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
                placeholder="Your name"
                autoComplete="name"
                style={{ width: "100%", border: "1px solid #e8e8e8", borderRadius: 8, padding: "11px 14px", fontSize: 13 }}
              />
              <input
                value={customerEmail}
                onChange={(event) => setCustomerEmail(event.target.value)}
                placeholder="Email address"
                type="email"
                autoComplete="email"
                style={{ width: "100%", border: "1px solid #e8e8e8", borderRadius: 8, padding: "11px 14px", fontSize: 13 }}
              />
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="Phone (optional)"
                autoComplete="tel"
                style={{ width: "100%", border: "1px solid #e8e8e8", borderRadius: 8, padding: "11px 14px", fontSize: 13 }}
              />
              <button
                type="button"
                disabled={draftState === "saving" || pricingState !== "verified"}
                onClick={async () => {
                  setDraftMessage("");
                  setDraftState("saving");
                  try {
                    const result = await onCreateDraftOrder({
                      customerName,
                      customerEmail,
                      phone: phone || undefined,
                    });
                    setDraftState("saved");
                    setDraftMessage(`Draft order ${result.orderNumber} created`);
                  } catch (error) {
                    setDraftState("error");
                    setDraftMessage(error instanceof Error ? error.message : "Unable to create draft order.");
                  }
                }}
                style={{
                  width: "100%",
                  border: "none",
                  borderRadius: 8,
                  padding: "13px 14px",
                  fontSize: 14,
                  fontWeight: 600,
                  background: pricingState === "verified" ? "#17251e" : "#e5e5e5",
                  color: "#fff",
                  cursor: draftState === "saving" || pricingState !== "verified" ? "not-allowed" : "pointer",
                  marginTop: 4,
                }}
              >
                {draftState === "saving" ? "Saving…" : "Save preview order"}
              </button>
              {draftMessage && (
                <div
                  style={{
                    fontSize: 12,
                    lineHeight: 1.5,
                    textAlign: "center",
                    color: draftState === "saved" ? "#15803d" : "#b45309",
                  }}
                >
                  {draftMessage}
                </div>
              )}
            </div>
            <p style={{ fontSize: 12, color: "#888", lineHeight: 1.5, textAlign: "center", marginTop: 14 }}>
              Unpaid preview draft only. No payment is taken.
            </p>
          </div>
        )}
      </div>
    </>
  );
}
