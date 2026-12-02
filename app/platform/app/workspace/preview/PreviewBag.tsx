"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import DefaultStoreMasthead from "@/components/pilots/DefaultStoreMasthead";
import shop from "@/components/pilots/default-store-shop.module.css";

import styles from "./preview-bag.module.css";

export const collectionId = "merchant-preview-collection";

const checkout = "/platform/app/workspace/checkout";

export default function PreviewBag({ children, hero, storeName, product, marketLabel }: {
  children: ReactNode;
  hero: ReactNode;
  storeName: string;
  product?: { name: string; price: string; testMarket: boolean };
  marketLabel?: string;
}) {
  const [added, setAdded] = useState(false);
  const bag = useRef<HTMLDialogElement>(null);

  return (
    <>
      <DefaultStoreMasthead home="#merchant-preview-top" brand={[storeName, "Store"]}
        shop={<Link href={`#${collectionId}`}>Shop all</Link>}
        bagCount={added ? 1 : 0} onBag={() => bag.current?.showModal()} />
      {hero}
      <section id={collectionId} className={`${shop.section} ${shop.homeProducts}`} aria-labelledby="merchant-preview-products">
        <div className={shop.sectionHeading}>
          <h2 id="merchant-preview-products">The current collection.</h2>
          {marketLabel && <span>{marketLabel}</span>}
        </div>
        {product ? (
          <div className={shop.grid}>
            <article className={shop.card}>
              {children}
              <button type="button" className={shop.choose} disabled={added} onClick={() => setAdded(true)}>
                {added ? "In your bag" : "Add to bag"}
              </button>
              <p role="status" className={shop.basketFeedback}>{added ? `${product.name} added` : ""}</p>
            </article>
          </div>
        ) : children}
      </section>
      <dialog ref={bag} className={styles.dialog} aria-labelledby="merchant-bag-title">
        <div>
          <h2 id="merchant-bag-title">Your bag</h2>
          {added && product ? (
            <>
              <p>{product.name} · Qty 1 · {product.price}</p>
              {product.testMarket ? (
                <>
                  <p>Review delivery and the total in test checkout. No real money moves.</p>
                  <Link className={shop.primary} href={checkout} onClick={() => bag.current?.close()}>
                    Continue to test checkout
                  </Link>
                </>
              ) : <p>Checkout testing is currently available for Nigeria products.</p>}

            </>
          ) : <p>Your bag is empty.</p>}
          <div className={styles.actions}>
            <form method="dialog"><button className={shop.secondary}>Continue shopping</button></form>
            {added && <button type="button" className={shop.secondary} onClick={() => setAdded(false)}>Remove item</button>}
          </div>
        </div>
      </dialog>
    </>
  );
}
