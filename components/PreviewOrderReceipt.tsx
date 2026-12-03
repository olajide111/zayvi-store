"use client";

import { useId, type Ref } from "react";
import PreviewKredalButton from "@/components/PreviewKredalButton";
import { usePreviewReceipt } from "@/hooks/usePreviewReceipt";
import type { DraftReceiptItem, RecoveredPreviewReceipt } from "@/lib/delivery";

export function DraftReceiptItems({ items }: { items: DraftReceiptItem[] }) {
  return (
    <ul aria-label="Items in this order" className="space-y-2 border-y border-[#dfe6e1] py-2 text-sm">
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

export function PreviewOrderReceipt({ receipt, headingRef }: {
  receipt: RecoveredPreviewReceipt;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const headingId = useId();
  const formatter = new Intl.NumberFormat(receipt.currency === "NGN" ? "en-NG" : "en-GB", {
    style: "currency", currency: receipt.currency,
  });
  const formatMoney = (value: number) => formatter.format(value);

  return (
    <section aria-labelledby={headingId} className="space-y-3 rounded-xl border border-[#dfe6e1] bg-[#f5f8f5] p-4">
      <h2 id={headingId} ref={headingRef} tabIndex={-1} className="font-semibold">{receipt.paymentStatus === "unpaid" ? "Draft order saved" : "Preview order"}</h2>
      <p className="break-words text-sm">{receipt.orderNumber}</p>
      <DraftReceiptItems items={receipt.items} />
      <dl className="space-y-1 text-sm">
        <div className="flex justify-between gap-2"><dt>Subtotal</dt><dd>{formatMoney(receipt.subtotal)}</dd></div>
        <div className="flex justify-between gap-2"><dt>Preview delivery</dt><dd>{formatMoney(receipt.shippingTotal)}</dd></div>
        <div className="flex justify-between gap-2 font-semibold"><dt>Order total</dt><dd>{formatMoney(receipt.total)}</dd></div>
      </dl>
      <p className="text-xs text-[#52635b]">
        Payment status: {receipt.paymentStatus.replaceAll("_", " ")}. Nothing will be shipped.
      </p>
      {receipt.buyerSquareCheckout && <PreviewKredalButton orderNumber={receipt.orderNumber} provider="square" />}
      {receipt.buyerTestCheckout && <PreviewKredalButton orderNumber={receipt.orderNumber} />}
    </section>
  );
}

export function PreviewOrderTracking({ market }: { market: "GB" | "NG" }) {
  const { result, retry } = usePreviewReceipt(market);

  return (
    <div className="mt-6 space-y-3">
      {result?.receipt ? <PreviewOrderReceipt receipt={result.receipt} /> : (
        <p role="status" className="text-sm text-[#52635b]">
          {!result ? "Checking for a saved Preview order…" : result.failed
            ? "Could not check for a saved Preview order."
            : "There’s no recent Preview order for this market in this browser."}
        </p>
      )}
      {result && <button type="button" onClick={retry} className="min-h-11 rounded-lg border border-[#215241] px-4 text-sm font-semibold text-[#215241]">
        Check order status
      </button>}
    </div>
  );
}
