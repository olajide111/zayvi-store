"use client";

import { useRef, useState, type ReactNode, type Ref } from "react";
import Link from "next/link";
import MerchantSizePicker from "@/components/themes/MerchantSizePicker";
import { previewVariantBagId, type PreviewMerchantVariant, type MerchantVariantSelection } from "@/lib/merchant-variants";
import { usePreviewBag } from "./usePreviewBag";
import DefaultStoreMasthead from "@/components/pilots/DefaultStoreMasthead";
import shop from "@/components/pilots/default-store-shop.module.css";

import styles from "./preview-bag.module.css";

export const collectionId = "merchant-preview-collection";

type BagItem = { id: string; name: string; price: string; checkoutHref: string } & Partial<MerchantVariantSelection>;

export default function PreviewBag({ children, cards, bagItems, storeId, market, hero, storeName, marketLabel, menu, useDefaultMenu, shopAllHref, marketSelector }: {
  children: ReactNode;
  bagItems: BagItem[];
  storeId: string;
  market: "GB" | "NG";
  cards: Array<{ id: string; name: string; price: string; category: string; checkoutHref?: string; previewNote?: string; themeProduct: { merchantVariants?: PreviewMerchantVariant[] } | { id: string }; content: ReactNode }>;
  hero: ReactNode;
  storeName: string;
  marketLabel?: string;
  menu: ReadonlyArray<{ anchor: string; label: string }>;
  useDefaultMenu: boolean;
  shopAllHref?: string;
  marketSelector?: ReactNode;
}) {
  const [selectedId, selectProduct] = usePreviewBag(storeId, market);
  const selected = bagItems.find(item => item.id === selectedId);
  const [sizes, setSizes] = useState<Record<string, string>>({});
  const [category, setCategory] = useState("");
  const categories = [...new Set(cards.map(card => card.category))].sort();
  const visibleCards = category ? cards.filter(card => card.category === category) : cards;
  const bag = useRef<HTMLDialogElement>(null);

  return (
    <>
      <DefaultStoreMasthead home="#merchant-preview-top" brand={[storeName, "Store"]}
        shop={(useDefaultMenu || menu.length > 0) && <nav className={styles.storeNavigation} aria-label="Store menu">
          {useDefaultMenu && <Link href={shopAllHref ?? `#${collectionId}`} onClick={() => setCategory("")}>All products</Link>}
          {menu.map(item => item.anchor === collectionId
            ? <Link key={item.anchor} href={shopAllHref ?? `#${collectionId}`} onClick={() => setCategory("")}>{item.label}</Link>
            : <a key={item.anchor} href={`#${item.anchor}`}>{item.label}</a>)}
        </nav>}
        marketSelector={marketSelector}
        bagCount={selected ? 1 : 0} onBag={() => bag.current?.showModal()} />
      {hero}
      <section id={collectionId} className={`${shop.section} ${shop.homeProducts} ${styles.catalogue}`} aria-labelledby="merchant-preview-products">
        <div className={`${shop.sectionHeading} ${styles.catalogueHeading}`}>
          <h2 id="merchant-preview-products">{shopAllHref ? "Products in this collection" : "All products"}</h2>
          {marketLabel && <span>{marketLabel}</span>}
        </div>
        {categories.length > 1 && (
          <label className={styles.categoryFilter}>
            Category
            <select value={category} onChange={event => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {categories.map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
        )}
        {visibleCards.length > 0 ? (
          <div className={styles.productGrid}>
            {visibleCards.map(card => {
              const variants = "merchantVariants" in card.themeProduct ? card.themeProduct.merchantVariants : undefined;
              const sku = sizes[card.id] ?? "";
              const bagId = previewVariantBagId(card.id, sku || undefined);
              const canAdd = !variants?.length || bagItems.some(item => item.id === bagId);
              return (
              <article key={card.id} className={`${shop.card} ${styles.productCard}`}>
                {card.content}
                {card.checkoutHref ? (
                  <>
                    {Boolean(variants?.length) && <MerchantSizePicker variants={variants!} sku={sku}
                      onSelect={value => setSizes(current => ({ ...current, [card.id]: value }))}
                      formatPrice={amount => new Intl.NumberFormat(market === "GB" ? "en-GB" : "en-NG", {
                        style: "currency", currency: market === "GB" ? "GBP" : "NGN",
                      }).format(Number(amount))} />}
                    <button type="button" className={`${shop.choose} ${styles.addToBag}`} disabled={!canAdd || selected?.id === bagId} onClick={() => selectProduct(bagId)}>
                      {selected?.id === bagId ? "In your bag" : selected ? "Replace item in bag" : "Add to bag"}
                    </button>
                    <p role="status" className={shop.basketFeedback}>{selected?.id === bagId ? `${card.name} added` : ""}</p>
                  </>
                ) : <p>{card.previewNote ?? "Draft preview"}</p>}
              </article>
              );
            })}
          </div>
        ) : children}
      </section>
      <PreviewBagDialog dialogRef={bag} selected={selected} onRemove={() => selectProduct()} onClose={() => bag.current?.close()} />
    </>
  );
}


export function PreviewBagDialog({ dialogRef, selected, onClose, onRemove }: {
  dialogRef: Ref<HTMLDialogElement>;
  selected?: { name: string; price: string; checkoutHref?: string } & Partial<MerchantVariantSelection>;
  onClose: () => void;
  onRemove: () => void;
}) {
  return (
      <dialog ref={dialogRef} className={styles.dialog} aria-labelledby="merchant-bag-title">
        <div>
          <h2 id="merchant-bag-title">Your bag</h2>
          {selected?.checkoutHref ? (
            <>
              <p>{selected.name} · Qty 1 · {selected.price}</p>
              {selected.sku && <p>Size {selected.size} · SKU {selected.sku}</p>}
              <p>Review delivery and the total in test checkout. No real money moves.</p>
              <Link className={`${shop.primary} ${styles.bagCheckout}`} href={selected.checkoutHref} onClick={() => onClose()}>
                Continue to test checkout
              </Link>

            </>
          ) : <p>Your bag is empty.</p>}
          <div className={styles.actions}>
            <form method="dialog"><button className={`${shop.secondary} ${styles.bagSecondary}`}>Continue shopping</button></form>
            {selected && <button type="button" className={`${shop.secondary} ${styles.bagSecondary}`} onClick={() => onRemove()}>Remove item</button>}
          </div>
        </div>
      </dialog>
  );
}
