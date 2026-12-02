"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import shop from "@/components/pilots/default-store-shop.module.css";

import styles from "./preview-bag.module.css";

const payments = "/platform/app/workspace/payments#test-checkout";

export default function PreviewBag({ children, name, price, testMarket }: {
  children: ReactNode;
  name: string;
  price: string;
  testMarket: boolean;
}) {
  const [added, setAdded] = useState(false);
  const bag = useRef<HTMLDialogElement>(null);

  return (
    <>
      {children}
      <div className={shop.lineControls}>
        <button type="button" disabled={added} onClick={() => setAdded(true)}>
          {added ? "Added to bag" : "Add to bag"}
        </button>
        <button type="button" onClick={() => bag.current?.showModal()}>
          Bag ({added ? 1 : 0})
        </button>
      </div>
      <p role="status" className={shop.basketFeedback}>{added ? "In your bag" : ""}</p>
      <dialog ref={bag} className={styles.dialog} aria-labelledby="merchant-bag-title">
        <div>
          <h2 id="merchant-bag-title">Your bag</h2>
          {added ? (
            <>
              <p>{name} · Qty 1 · {price}</p>
              {testMarket ? (
                <>
                  <p>Review delivery and the total in test checkout. No real money moves.</p>
                  <Link className={shop.primary} href={payments} onClick={() => bag.current?.close()}>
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
