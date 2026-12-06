"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { X, Minus, Plus } from "lucide-react";
import { useModalDialog } from "@/hooks/useModalDialog";
import CatalogueImage from "../CatalogueImage";
import SizePicker from "../SizePicker";
import { cleanProductTitle, cleanProductDescription } from "@/lib/product-cleaning";
import styles from "./default-store-shop.module.css";

type Props = {
  name: string;
  image: string;
  category: string;
  description?: string;
  sizeGuide?: string;
  sizes: string[];
  colours: string[];
  formatTotal: (quantity: number) => string;
  productHref: string;
  ready: boolean;
  maxQuantity: number;
  error?: string;
  onClose: () => void;
  onAdd: (quantity: number, colour?: string, size?: string) => void;
};

export default function DefaultStoreQuickShop({
  name, image, category, description, sizeGuide, sizes, colours, formatTotal, productHref, ready, maxQuantity, error, onClose, onAdd,
}: Props) {
  const dialog = useModalDialog(true, onClose);
  const title = useId();
  const guide = useId();
  const [size, setSize] = useState("");
  const [colour, setColour] = useState(colours.length === 1 ? colours[0] : "");
  const [quantity, setQuantity] = useState(1);
  const [selectionError, setSelectionError] = useState("");

  const displayTitle = cleanProductTitle(name, 60);
  const displayDesc = cleanProductDescription(description, 160);

  function add() {
    if ((sizes.length && !size) || (colours.length && !colour)) {
      setSelectionError(sizes.length && !size ? "Select a size." : "Select a colour.");
      return;
    }
    setSelectionError("");
    onAdd(quantity, colour || undefined, size || undefined);
  }

  return (
    <div className={styles.quickOverlay} onClick={onClose}>
      <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby={title} tabIndex={-1} className={styles.quickShop} onClick={event => event.stopPropagation()}>
        <button type="button" className={styles.closeQuick} aria-label="Close quick shop" onClick={onClose}><X size={19} aria-hidden="true" /></button>
        <div className={styles.detail}>
          <div className={styles.productMedia}>
            <CatalogueImage src={image} alt={displayTitle} fallback={displayTitle} />
          </div>
          <div className={styles.purchase}>
            <p className={styles.eyebrow}>{category}</p>
            <h2 id={title}>{displayTitle}</h2>
            <p className={styles.price}>{formatTotal(1)}</p>
            {displayDesc && <p>{displayDesc}</p>}
            {sizes.length > 0 && <SizePicker sizes={sizes} selected={size} required guideId={sizeGuide ? guide : undefined} onSelect={value => { setSize(value); setSelectionError(""); }} />}
            {colours.length > 0 && (
              <fieldset>
                <legend>Colour</legend>
                <div className={styles.options}>
                  {colours.map(value => <button key={value} type="button" aria-pressed={colour === value} onClick={() => { setColour(value); setSelectionError(""); }}>{value}</button>)}
                </div>
              </fieldset>
            )}
            <div className={styles.quantity} role="group" aria-label="Quantity">
              <span>Quantity</span>
              <button type="button" aria-label="Decrease quantity" disabled={quantity === 1} onClick={() => setQuantity(quantity - 1)}><Minus size={16} aria-hidden="true" /></button>
              <output>{quantity}</output>
              <button type="button" aria-label="Increase quantity" disabled={quantity === maxQuantity} onClick={() => setQuantity(quantity + 1)}><Plus size={16} aria-hidden="true" /></button>
            </div>
            {(selectionError || error) && <p className={styles.error} role="alert">{selectionError || error}</p>}
            <div className={styles.purchaseAction}>
              <button type="button" className={styles.primary} disabled={!ready} onClick={add}>Add to bag · {formatTotal(quantity)}</button>
            </div>
            {sizeGuide && <details id={guide}><summary>Size guide & fit</summary><p>{sizeGuide}</p></details>}
            <Link className={styles.quickDetails} href={productHref} onClick={onClose}>View full product details</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
