"use client";

import { useId, useState } from "react";
import type { DeliveryAddress } from "@/lib/delivery";
import type { PrintfulDraftReview } from "@/lib/printful/printful";

export type ReviewAddress = DeliveryAddress & { countryCode: string };

const placementNames: Record<string, string> = {
  default: "Front", front: "Front", back: "Back", front_dtf: "Front print",
  back_dtf: "Back print", front_dtf_hat: "Cap front print", chest_left_dtf: "Left chest print", preview: "Product preview",
};

function addressLines(address: Pick<ReviewAddress, "line1" | "line2" | "city" | "postcode" | "countryCode">) {
  return [address.line1, address.line2, address.city, address.postcode,
    address.countryCode === "GB" ? "United Kingdom" : address.countryCode].filter(Boolean);
}

function comparableAddress(address: Pick<ReviewAddress, "line1" | "line2" | "city" | "postcode" | "countryCode">) {
  return [address.line1, address.line2, address.city, address.postcode.replace(/\s/g, ""), address.countryCode]
    .map(value => value.trim().toLowerCase().replace(/\s+/g, " ")).join("|");
}

type ReviewState = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; review: PrintfulDraftReview };

export default function PrintfulDraftReviewPanel({ endpoint, expectedAddress }: {
  endpoint: string;
  expectedAddress?: ReviewAddress | null;
}) {
  const sectionId = useId();
  const [state, setState] = useState<ReviewState | null>(null);

  async function loadReview() {
    setState({ status: "loading" });
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      const data = await response.json().catch(() => null) as { review?: PrintfulDraftReview; error?: string } | null;
      if (!response.ok || !data?.review) {
        setState({ status: "error", message: data?.error ?? "Could not load the Printful draft. Try again." });
        return;
      }
      setState({ status: "ready", review: data.review });
    } catch {
      setState({ status: "error", message: "Could not reach Zayvi. Try again." });
    }
  }

  return (
    <div className="mt-3 border-t border-[#dfe6e1] pt-3">
      <button
        type="button"
        aria-expanded={state !== null}
        aria-controls={sectionId}
        disabled={state?.status === "loading"}
        onClick={() => state ? setState(null) : void loadReview()}
        className="min-h-11 rounded-lg border border-[#215241] px-3 font-semibold text-[#215241] disabled:opacity-60"
      >
        {state?.status === "loading" ? "Loading draft review…" : state ? "Hide draft review" : "Review Printful draft"}
      </button>
      <div id={sectionId}>
        {state?.status === "loading" && <p role="status" className="mt-2">Reading the linked draft from Printful.</p>}
        {state?.status === "error" && (
          <div className="mt-2">
            <p role="alert" className="text-red-800">{state.message}</p>
            <button className="mt-1 min-h-11 underline" type="button" onClick={() => void loadReview()}>Try again</button>
          </div>
        )}
        {state?.status === "ready" && (
          <ReviewDetails review={state.review} expectedAddress={expectedAddress} />
        )}
      </div>
    </div>
  );
}

function ReviewDetails({ review, expectedAddress }: {
  review: PrintfulDraftReview;
  expectedAddress?: ReviewAddress | null;
}) {
  const { recipient, costs } = review;
  const complete = recipient?.line1 && recipient.city && recipient.postcode && recipient.countryCode;
  const addressMismatch = complete && expectedAddress && comparableAddress(recipient) !== comparableAddress(expectedAddress);
  const price = costs ? new Intl.NumberFormat("en-GB", { style: "currency", currency: costs.currency }) : null;
  const costLines = costs ? [
    { label: "Items", value: costs.subtotal }, { label: "Delivery", value: costs.shipping },
    { label: "VAT", value: costs.vat }, { label: "Tax", value: costs.tax },
    { label: "Fulfilment fee", value: costs.fulfilmentFee || null },
    { label: "Digitisation", value: costs.digitization || null },
    { label: "Additional fee", value: costs.additionalFee || null },
    { label: "Total", value: costs.total },
  ] : [];

  return (
    <section aria-label={`Review of Printful draft ${review.id}`} className="mt-3 rounded-xl bg-[#f5f8f5] p-4 text-sm leading-6">
      <p className="font-semibold text-[#215241]">Printful draft {review.id} · Unpaid and unsubmitted</p>
      <div className="mt-3 grid gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0 rounded-lg bg-white p-3">
          <h3 className="font-semibold">Items and artwork</h3>
          {review.items.length ? (
            <ul className="mt-1 divide-y divide-[#dfe6e1]">
              {review.items.map((item, index) => (
                <li key={index} className="py-2 first:pt-0">
                  <p>{item.name || "Printful item"}</p>
                  <p className="text-xs">Variant {item.variantId ?? "unavailable"} · Quantity {item.quantity}</p>
                  <ul className="mt-1 space-y-1 text-xs">
                    {item.files.map((file, fileIndex) => (
                      <li key={fileIndex} className="break-words">
                        <span className="font-medium">{placementNames[file.type] ?? (file.type || "Artwork")}</span>
                        {file.filename && <> · {file.filename}</>}
                        {file.status && <> · {file.status === "ok" ? "Ready" : file.status}</>}
                        {file.previewUrl && <> · <a href={file.previewUrl} target="_blank" rel="noreferrer" className="font-semibold underline">{file.type === "preview" ? "View product preview" : "View artwork"}</a></>}
                      </li>
                    ))}
                  </ul>
                  {!item.files.length && <p className="text-xs text-amber-900">Printful returned no artwork for this item.</p>}
                </li>
              ))}
            </ul>
          ) : <p className="text-amber-900">Printful returned no items for this draft.</p>}
        </div>
        <div className="rounded-lg bg-white p-3">
          <h3 className="font-semibold">Printful delivery address</h3>
          {recipient && (
            <address className="mt-1 not-italic">
              {recipient.name && <div>{recipient.name}</div>}
              {addressLines(recipient).map((line, index) => <div key={index}>{line}</div>)}
            </address>
          )}
          {!complete && <p className="mt-1 text-amber-900">Printful did not return a complete address.</p>}
          {addressMismatch && (
            <div className="mt-2 border-t border-[#dfe6e1] pt-2">
              <p className="font-semibold text-amber-900">Delivery address differs from the Zayvi order.</p>
              <p className="mt-1 text-xs">{addressLines(expectedAddress).join(", ")}</p>
            </div>
          )}
        </div>
        <div className="rounded-lg bg-white p-3">
          <h3 className="font-semibold">Printful draft cost</h3>
          {price ? (
            <dl className="mt-1">
              {costLines.map(({ label, value }) => value !== null && (
                <div key={label} className={label === "Total" ? "mt-1 flex justify-between gap-2 border-t border-[#dfe6e1] pt-1 font-semibold" : "flex justify-between gap-2"}>
                  <dt>{label}</dt><dd className="whitespace-nowrap tabular-nums">{price.format(value)}</dd>
                </div>
              ))}
            </dl>
          ) : <p className="mt-1 text-amber-900">Printful has not provided a total for this draft yet.</p>}
        </div>
      </div>
    </section>
  );
}
