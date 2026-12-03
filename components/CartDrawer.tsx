"use client";

import defaultStyles from "./default-storefront.module.css";
import PreviewKredalButton from "@/components/PreviewKredalButton";
import {useModalDialog} from "@/hooks/useModalDialog";
import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  isDeliveryQuote, type DeliveryAddress, type DeliveryQuote,
  type DraftOrderDetails, type DraftOrderReceipt, type DraftReceiptItem, type RecoveredPreviewReceipt,
} from "@/lib/delivery";

const STORE_COLOR = "#215241";
const emptyAddress: DeliveryAddress = { line1: "", line2: "", city: "", region: "", postcode: "" };
const fieldClass = "mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-[#9eafa3] px-3 text-base focus-visible:outline-2 focus-visible:outline-[#215241]";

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

export function DraftReceiptItems({ items }: { items: DraftReceiptItem[] }) {
  return (
    <ul aria-label="Items in this draft" className="space-y-2 border-y border-[#dfe6e1] py-2 text-sm">
      {items.map(({ id, name, qty, selectedColor, selectedSize }) => (
        <li key={JSON.stringify([id, selectedColor, selectedSize])} className="flex justify-between gap-2">
          <div className="min-w-0">
            <p className="break-words">{name}</p>
            {(selectedColor || selectedSize) && (
              <p className="break-words text-[#52635b]">{[selectedColor, selectedSize].filter(Boolean).join(" · ")}</p>
            )}
          </div>
          <p className="shrink-0">Qty {qty}</p>
        </li>
      ))}
    </ul>
  );
}

type Props = {
  cart: CartItem[];
  open: boolean;
  defaultDesign?: boolean;
  onClose: () => void;
  onQty: (id: string, color: string | undefined, size: string | undefined, d: number) => void;
  onRemove: (id: string, color: string | undefined, size: string | undefined) => void;
  onCreateDraftOrder: (details: DraftOrderDetails) => Promise<DraftOrderReceipt>;
  verifiedSubtotal: number | null;
  pricingState: "idle" | "checking" | "verified" | "error";
  pricingIssue?: { message: string; item: Pick<CartItem, "id" | "selectedColor" | "selectedSize"> };
  onRetryPricing: () => void;
  marketCode: "GB" | "NG";
};

export default function CartDrawer({
  cart,
  open,
  defaultDesign = false,
  onClose,
  onQty,
  onRemove,
  onCreateDraftOrder,
  verifiedSubtotal,
  pricingState,
  pricingIssue,
  onRetryPricing,
  marketCode,
}: Props) {
  const dialog=useModalDialog(open,onClose);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState(emptyAddress);
  const [saving, setSaving] = useState(false);
  const [localReceipt, setLocalReceipt] = useState<{ market: Props["marketCode"]; receipt: RecoveredPreviewReceipt } | null>(null);
  const [recovery, setRecovery] = useState<{ market: Props["marketCode"]; revision: number; receipt: RecoveredPreviewReceipt | null; failed?: boolean } | null>(null);
  const [draftMessage, setDraftMessage] = useState("");
  const [quoteResult, setQuoteResult] = useState<{ market: string; revision: number; quote: DeliveryQuote | null } | null>(null);
  const [revision, setRevision] = useState(0);
  const quote = quoteResult?.market === marketCode && quoteResult.revision === revision ? quoteResult.quote : null;
  const quoteFailed = quoteResult?.market === marketCode && quoteResult.revision === revision && !quoteResult.quote;
  const hasItems = cart.length > 0;
  const savedReceipt = localReceipt?.market === marketCode ? localReceipt.receipt : null;
  const currentRecovery = recovery?.market === marketCode && recovery.revision === revision ? recovery : null;
  const receipt = savedReceipt ?? currentRecovery?.receipt;
  const isNigeria = marketCode === "NG";
  const subtotal = pricingState === "verified" ? verifiedSubtotal : null;
  const receiptHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (open && !hasItems && receipt) receiptHeading.current?.focus();
  }, [open, hasItems, receipt]);

  useEffect(() => {
    if (!open || !hasItems) return;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 15_000);

    fetch(`/api/storefront/delivery?market=${marketCode}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => response.ok ? await response.json() : null)
      .then((data) => {
        if (active) setQuoteResult({ market: marketCode, revision, quote: isDeliveryQuote(data, marketCode) ? data : null });
      })
      .catch(() => {
        if (active) setQuoteResult({ market: marketCode, revision, quote: null });
      })
      .finally(() => clearTimeout(timer));

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, hasItems, marketCode, revision]);

  useEffect(() => {
    if (!open || hasItems || savedReceipt) return;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 15_000);

    async function recoverReceipt() {
      try {
        const response = await fetch(`/api/storefront/checkout/status?market=${marketCode}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok && response.status !== 404) throw new Error("Preview order lookup failed");
        const receipt = response.ok ? (await response.json()).receipt ?? null : null;
        if (active) setRecovery({ market: marketCode, revision, receipt });
      } catch {
        if (active) setRecovery({ market: marketCode, revision, receipt: null, failed: true });
      } finally {
        clearTimeout(timer);
      }
    }

    void recoverReceipt();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, hasItems, marketCode, revision, savedReceipt]);

  async function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || (!quote && !quoteFailed) || subtotal === null) return;
    setSaving(true);
    setDraftMessage("");
    const items = cart.map(({ id, name, qty, selectedColor, selectedSize }) => ({ id, name, qty, selectedColor, selectedSize }));
    try {
      const result = await onCreateDraftOrder({
        customerName,
        customerEmail,
        phone: phone.trim() || undefined,
        ...(quote ? { deliveryAddress: address, shippingMinor: quote.shippingMinor } : {}),
      });
      setLocalReceipt({ market: marketCode, receipt: { ...result, items, paymentStatus: "unpaid" } });
      setCustomerName("");
      setCustomerEmail("");
      setPhone("");
      setAddress(emptyAddress);
    } catch (error) {
      setDraftMessage(error instanceof Error ? error.message : "Unable to create draft order.");
      setRevision((current) => current + 1);
    } finally {
      setSaving(false);
    }
  }

  const currency = marketCode === "NG" ? "NGN" : "GBP";
  const formatMoney = (value: number, code = currency) =>
    new Intl.NumberFormat(code === "NGN" ? "en-NG" : "en-GB", {
      style: "currency",
      currency: code,
    }).format(value);
  const cnt = cart.reduce((a, i) => a + i.qty, 0);

  return (
    <>
      <div
        className={defaultDesign ? defaultStyles.bagMotion : undefined}
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,.45)",
          zIndex: 1100,
          opacity: open ? 1 : 0,
          pointerEvents: open ? "all" : "none",
          transition: "opacity .3s",
        }}
      />
      <div ref={dialog} role="dialog" aria-modal={open?true:undefined} aria-label={defaultDesign ? "Your shopping bag" : "Your shopping cart"} className={defaultDesign ? defaultStyles.bagMotion : undefined} aria-hidden={!open} inert={!open} tabIndex={-1}
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          width: 400,
          maxWidth: "100%",
          background: "#fff",
          zIndex: 1101,
          display: "flex",
          flexDirection: "column",
          transform: open ? "translateX(0)" : "translateX(100%)",
          transition: "transform .35s cubic-bezier(.4,0,.2,1)",
          boxShadow: "-8px 0 40px rgba(0,0,0,.14)",
        }}
      >
        <div style={{ padding: "20px 24px", borderBottom: "1px solid #f0f0f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800, color: "#111" }}>{defaultDesign ? "Your bag" : "Your Cart"}</div>
            <div style={{ fontSize: 12, color: "#aaa", marginTop: 2 }}>
              {cnt} item{cnt !== 1 ? "s" : ""}
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close cart"
            style={{ width: 34, height: 34, borderRadius: "50%", border: "1px solid #eee", background: "#fafafa", cursor: "pointer", fontSize: 16 }}
          >
            ✕
          </button>
        </div>

        <div style={{ padding: "12px 24px", background: "#fafafa", borderBottom: "1px solid #f0f0f0" }}>
          <div style={{ fontSize: 12, color: STORE_COLOR, fontWeight: 700 }}>
            Preview {marketCode === "NG" ? "Nigeria · NGN" : "United Kingdom · GBP"} — Preview orders only
          </div>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "16px 24px" }}>
          {!hasItems && receipt ? (
            <section aria-labelledby="draft-receipt" className="space-y-3 rounded-xl border border-[#dfe6e1] bg-[#f5f8f5] p-4">
              <h2 id="draft-receipt" ref={receiptHeading} tabIndex={-1} className="font-semibold">{receipt.paymentStatus === "unpaid" ? "Draft order saved" : "Preview order"}</h2>
              <p className="break-words text-sm">{receipt.orderNumber}</p>
              <DraftReceiptItems items={receipt.items} />
              <dl className="space-y-1 text-sm">
                <div className="flex justify-between gap-2"><dt>Subtotal</dt><dd>{formatMoney(receipt.subtotal, receipt.currency)}</dd></div>
                <div className="flex justify-between gap-2"><dt>Preview delivery</dt><dd>{formatMoney(receipt.shippingTotal, receipt.currency)}</dd></div>
                <div className="flex justify-between gap-2 font-semibold"><dt>Draft total</dt><dd>{formatMoney(receipt.total, receipt.currency)}</dd></div>
              </dl>
              <p className="text-xs text-[#52635b]">
                Payment status: {receipt.paymentStatus.replaceAll("_", " ")}. Nothing will be shipped.
              </p>
              {receipt.buyerSquareCheckout && <PreviewKredalButton orderNumber={receipt.orderNumber} provider="square" />}
              {receipt.buyerTestCheckout && <PreviewKredalButton orderNumber={receipt.orderNumber} />}
            </section>
          ) : !hasItems && !currentRecovery ? (
            <p role="status" className="text-sm">Checking for a saved Preview order…</p>
          ) : !hasItems && currentRecovery?.failed ? (
            <div className="text-sm">
              <p role="status">Could not check for a saved Preview order.</p>
              <button type="button" className="mt-2 min-h-11 text-[#215241] underline" onClick={() => setRevision((current) => current + 1)}>Check again</button>
            </div>
          ) : !hasItems ? (
            <div style={{ textAlign: "center", padding: "60px 0" }}>
              <div style={{ fontSize: 48, marginBottom: 12 }}>🛒</div>
              <div style={{ fontSize: 14, color: "#aaa" }}>Your cart is empty</div>
            </div>
          ) : (
            cart.map((item) => {
              const issue = pricingIssue?.item;
              const issueMessage = issue?.id === item.id &&
                issue.selectedColor === item.selectedColor && issue.selectedSize === item.selectedSize
                ? pricingIssue?.message
                : undefined;
              return (
                <div
                  key={`${item.id}-${item.selectedColor || ""}-${item.selectedSize || ""}`}
                  style={{ display: "flex", gap: 14, paddingBottom: 16, marginBottom: 16, borderBottom: "1px solid #f5f5f5" }}
                >
                  <div style={{ width: 68, height: 68, background: "#f9f9f9", borderRadius: 10, overflow: "hidden", flexShrink: 0 }}>
                    {item.image ? (
                      <img src={item.image} alt={item.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    ) : (
                      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28 }}>
                        {item.emoji}
                      </div>
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#111", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.name}
                    </div>
                    {(item.selectedColor || item.selectedSize) && (
                      <div style={{ fontSize: 11, color: "#aaa", marginTop: 2 }}>
                        {[item.selectedColor, item.selectedSize].filter(Boolean).join(" · ")}
                      </div>
                    )}
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
                      <div style={{ display: "flex", border: "1px solid #e5e5e5", borderRadius: 6 }}>
                        <button disabled={saving} onClick={() => onQty(item.id, item.selectedColor, item.selectedSize, -1)} style={{ width: 28, height: 28, background: "none", border: "none", cursor: "pointer" }}>−</button>
                        <span style={{ width: 28, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 600 }}>{item.qty}</span>
                        <button disabled={saving} onClick={() => onQty(item.id, item.selectedColor, item.selectedSize, 1)} style={{ width: 28, height: 28, background: "none", border: "none", cursor: "pointer" }}>+</button>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        {subtotal !== null && <div style={{ fontSize: 14, fontWeight: 800 }}>{formatMoney(Math.round(item.price * 100) * item.qty / 100)}</div>}
                        <button aria-label={`Remove ${[item.name, item.selectedColor, item.selectedSize].filter(Boolean).join(", ")}`} disabled={saving} onClick={() => onRemove(item.id, item.selectedColor, item.selectedSize)} style={{ fontSize: 10, color: "#ccc", background: "none", border: "none", cursor: "pointer" }}>
                          Remove
                        </button>
                      </div>
                    </div>
                    {issueMessage && <p role="alert" className="mt-2 text-sm text-red-800">{issueMessage} Remove this item to continue.</p>}
                  </div>
                </div>
              );
            })
          )}
          {hasItems && (
            <section aria-labelledby="cart-delivery" className="mt-2 space-y-4 border-t border-[#e4e9e5] pt-4 pb-4">
              <h2 id="cart-delivery" className="text-base font-semibold">Delivery details</h2>
              <p className="text-sm text-[#52635b]">Use a sample address for this unpaid Preview order.</p>
              <dl className="space-y-2 rounded-xl bg-[#f3f7f2] p-3 text-sm">
                <div className="flex justify-between gap-2"><dt>Subtotal</dt><dd>{subtotal === null ? "—" : formatMoney(subtotal)}</dd></div>
                <div className="flex justify-between gap-2"><dt>Preview delivery</dt><dd>{quote ? formatMoney(quote.shippingMinor / 100) : "—"}</dd></div>
                <div className="flex justify-between gap-2 border-t border-[#dfe6e1] pt-2 font-semibold"><dt>Estimated draft total</dt><dd>{quote && subtotal !== null ? formatMoney(subtotal + quote.shippingMinor / 100) : "—"}</dd></div>
              </dl>
              {pricingState === "error" && !pricingIssue && (
                <div className="text-sm">
                  <p role="status">Cart prices could not be checked.</p>
                  <button type="button" disabled={saving} className="mt-2 min-h-11 text-[#215241] underline" onClick={onRetryPricing}>Check prices again</button>
                </div>
              )}
              {quoteFailed && (
                <div className="text-sm">
                  <p role="status">Preview delivery is unavailable. You can still save a draft without an address or delivery fee.</p>
                  <button type="button" className="mt-2 min-h-11 text-[#215241] underline" onClick={() => setRevision((current) => current + 1)}>Check again</button>
                </div>
              )}
              {!quote && !quoteFailed ? <p role="status" className="text-sm">Checking delivery setup…</p> : (
                <form onSubmit={saveDraft} className="space-y-3 text-sm">
                  <label className="block">Full name
                    <input className={fieldClass} value={customerName} onChange={(event) => setCustomerName(event.target.value)} autoComplete="name" maxLength={120} required />
                  </label>
                  <label className="block">Email address
                    <input className={fieldClass} value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} type="email" autoComplete="email" maxLength={254} required />
                  </label>
                  <label className="block">Phone (optional)
                    <input className={fieldClass} value={phone} onChange={(event) => setPhone(event.target.value)} type="tel" autoComplete="tel" maxLength={32} />
                  </label>
                  {quote && <fieldset className="min-w-0 space-y-3">
                    <legend className="font-semibold">{isNigeria ? "Nigeria" : "United Kingdom"} address</legend>
                    {([
                      ["line1", "Street address", "address-line1", true],
                      ["line2", "Flat, unit or landmark (optional)", "address-line2", false],
                      ["city", "Town or city", "address-level2", true],
                      ["region", isNigeria ? "State or FCT" : "County (optional)", "address-level1", isNigeria],
                      ["postcode", isNigeria ? "Postcode (optional)" : "Postcode", "postal-code", !isNigeria],
                    ] as const).map(([key, label, autocomplete, required]) => (
                      <label key={key} className="block">{label}
                        <input
                          className={fieldClass}
                          value={address[key]}
                          onChange={(event) => setAddress((current) => ({ ...current, [key]: event.target.value }))}
                          autoComplete={"shipping " + autocomplete}
                          inputMode={isNigeria && key === "postcode" ? "numeric" : undefined}
                          maxLength={120}
                          required={required}
                        />
                      </label>
                    ))}
                  </fieldset>}
                  <button type="submit" disabled={saving || subtotal === null} className="min-h-11 w-full rounded-lg bg-[#215241] px-3 font-semibold text-white disabled:opacity-50">
                    {saving ? "Saving draft…" : quote ? "Save Preview draft order" : "Save draft without delivery"}
                  </button>
                  {(pricingState === "idle" || pricingState === "checking") && <p role="status" className="text-[#52635b]">Checking current cart prices…</p>}
                </form>
              )}
              {draftMessage && <p role="alert" className="text-sm text-red-800">{draftMessage}</p>}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
