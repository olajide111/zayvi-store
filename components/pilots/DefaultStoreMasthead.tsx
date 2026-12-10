import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import type { ReactNode, Ref } from "react";
import styles from "./default-store-shop.module.css";

export default function DefaultStoreMasthead({ home, brand, wordmark, shop, search, marketSelector, bagCount, onBag, bagRef }: {
  home: string;
  brand: [string, string];
  wordmark?: ReactNode;
  shop: ReactNode;
  search?: ReactNode;
  marketSelector?: ReactNode;
  bagCount: number | null;
  onBag: () => void;
  bagRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <header className={styles.header}>
      <Link className={styles.brand} href={home}>{wordmark ?? <>{brand[0]}<span>{brand[1]}</span></>}</Link>
      {shop}
      <div className={styles.headerActions}>
        {search}
        {marketSelector}
        <button ref={bagRef} type="button" className={styles.basketButton} onClick={onBag}
          aria-label={bagCount === null ? "Basket, loading" : `Basket, ${bagCount} ${bagCount === 1 ? "item" : "items"}`}>
          <ShoppingBag size={16} aria-hidden="true" />
          <span>Bag</span><span className={styles.bagCount}>{bagCount ?? "…"}</span>
        </button>
      </div>
    </header>
  );
}
