"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import type { PreviewMerchantVariant } from "@/lib/merchant-variants";
import styles from "./shop.module.css";

export default function MerchantSizePicker({ variants, sku, onSelect, formatPrice }: {
  variants: PreviewMerchantVariant[];
  sku: string;
  onSelect: (sku: string) => void;
  formatPrice?: (price: string) => string;
}) {
  const selected = variants.find(variant => variant.sku === sku);
  const held = variants.filter(variant => variant.stockCheck || variant.stockCheckHref);
  const [feedback, setFeedback] = useState("");
  const [checking, startCheck] = useTransition();

  function checkStock({ size, stockCheck }: PreviewMerchantVariant) {
    if (!stockCheck) return;
    setFeedback(`Checking availability for ${size}…`);
    startCheck(async () => {
      try {
        setFeedback(`${size}. ${await stockCheck()}`);
      } catch {
        setFeedback(`${size}. Availability could not be checked. Try again shortly.`);
      }
    });
  }

  return (
    <>
    <label>
      Size
      <select value={sku} onChange={event => onSelect(event.target.value)} required>
        <option value="" disabled>Choose a size</option>
        {variants.map(variant => (
          <option key={variant.sku} value={variant.sku} disabled={variant.stock === 0}>
            {variant.size}{variant.stockCheck || variant.stockCheckHref ? " (temporarily held)" : variant.stock === 0 ? " (sold out)" : variant.price && formatPrice ? ` · ${formatPrice(variant.price)}` : ""}
          </option>
        ))}
      </select>
    </label>
    {held.length > 0 && <ul aria-label="Sizes held in test checkout">
      {held.map(variant => <li key={variant.sku}>
        {variant.stockCheck
          ? <button type="button" className={styles.stockCheck} disabled={checking} onClick={() => checkStock(variant)}>Check availability for {variant.size}</button>
          : variant.stockCheckHref && <Link href={variant.stockCheckHref} prefetch={false}>Check availability for {variant.size}</Link>}
      </li>)}
    </ul>}
    {feedback && <p role="status">{feedback}</p>}
    {selected?.sizeNote && <p>{selected.sizeNote}</p>}
    </>
  );
}
