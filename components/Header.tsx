"use client";

import Link from "next/link";
import ZayviWordmark from "@/components/ZayviWordmark";
import DefaultStoreMasthead from "./pilots/DefaultStoreMasthead";
import { marketPath } from "@/lib/storefront-market";
import { useRef, type ReactNode, type Ref } from "react";
import { ChevronDown, Search, ShoppingBag } from "lucide-react";
import { contentUrl, type ContentMarket } from "@/lib/storefront-content";
import styles from "./default-storefront.module.css";

type Props = {
  market: ContentMarket;
  categories?:string[];
  cartCount: number;
  onCartOpen: () => void;
  onSearch: () => void;
  onShopAll: () => void;
  onBestSellers: () => void;
  onCategory: (category: string) => void;
  scrolled: boolean;
  defaultDesign?: boolean;
  bagButtonRef?: Ref<HTMLButtonElement>;
  marketSelector?: ReactNode;
};

export default function Header({ categories=[], market, cartCount, onCartOpen, onSearch, onShopAll, onBestSellers, onCategory, scrolled, defaultDesign = false, bagButtonRef, marketSelector }: Props) {
  const shop = useRef<HTMLDetailsElement>(null);

  function select(action: () => void) {
    if (shop.current) {
      shop.current.open = false;
      shop.current.querySelector("summary")?.focus({ preventScroll: true });
    }
    action();
  }

  if (defaultDesign) {
    return (
      <div className={styles.connectedNavigation}>
        <DefaultStoreMasthead home={marketPath("/", market)} brand={["ZAYVI", "STORE"]} bagCount={cartCount} onBag={onCartOpen} bagRef={bagButtonRef} marketSelector={marketSelector}
          wordmark={<ZayviWordmark alt="Zayvi Store" className="block h-auto w-20 sm:w-24" />}
          shop={<button type="button" className={styles.connectedShopAll} onClick={onShopAll}>Shop all</button>}
          search={<button type="button" className={styles.connectedSearch} onClick={onSearch} aria-label="Search products"><Search size={18} aria-hidden="true" /></button>}
        />
      </div>
    );
  }

  const item = "block min-h-11 w-full rounded-md px-3 py-2 text-left text-sm font-medium hover:bg-[#f5f5f3]";
  const showCategoryBar = categories.length > 0;

  return (
    <nav aria-label="Storefront" className={`sticky top-0 z-[900] border-b border-[#eee] bg-white/95 backdrop-blur-sm text-[#0f1f18]${scrolled ? " shadow-sm" : ""}`}>
      <div className="mx-auto flex min-h-[64px] max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-8">
        <Link href={marketPath("/", market)} className="shrink-0 font-serif text-[22px] font-medium tracking-[-0.02em]">
          ZAYVI
        </Link>

        <div className="hidden items-center gap-1 text-[13px] font-medium sm:flex">
          <details ref={shop} className="relative"
            onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && event.currentTarget.open) {
                event.currentTarget.open = false;
                event.currentTarget.querySelector("summary")?.focus();
              }
            }}
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-md px-3 hover:bg-[#f5f5f3] [&::-webkit-details-marker]:hidden">
              Shop <ChevronDown size={12} aria-hidden="true" />
            </summary>
            <ul className="absolute top-full left-1/2 z-10 mt-1 w-44 -translate-x-1/2 rounded-lg border border-[#eee] bg-white p-1.5 shadow-lg">
              <li><button type="button" className={item} onClick={() => select(onShopAll)}>All products</button></li>
              <li><button type="button" className={item} onClick={() => select(onBestSellers)}>The edit</button></li>
              {categories.map((category) => (
                <li key={category}><button type="button" className={item} onClick={() => select(() => onCategory(category))}>{category}</button></li>
              ))}
            </ul>
          </details>
          <button type="button" onClick={onBestSellers} className="min-h-11 rounded-md px-3 hover:bg-[#f5f5f3]">Collections</button>
          <Link href={contentUrl(market)} className="inline-flex min-h-11 items-center rounded-md px-3 hover:bg-[#f5f5f3]">Guides</Link>
        </div>

        <div className="flex items-center gap-1">
          <button type="button" onClick={onSearch} aria-label="Search products" className="flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-[#f5f5f3]">
            <Search size={18} aria-hidden="true" />
          </button>
          <button ref={bagButtonRef} type="button" onClick={onCartOpen} aria-label={cartCount ? `Bag, ${cartCount} ${cartCount === 1 ? "item" : "items"}` : "Bag"} className="relative flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-[#f5f5f3]">
            <ShoppingBag size={18} aria-hidden="true" />
            {cartCount > 0 && <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 min-w-[18px] rounded-full bg-[#0f1f18] px-1 text-[10px] leading-[18px] font-semibold text-white">{cartCount}</span>}
          </button>
        </div>
      </div>
      {showCategoryBar&&<div className="border-t border-[#f0f0ee]"><div className="mx-auto flex max-w-[1400px] gap-1 overflow-x-auto px-4 py-1.5 sm:px-8" aria-label="Product categories">{categories.map(category=><button key={category} type="button" onClick={()=>onCategory(category)} className="min-h-9 shrink-0 rounded-md px-3 text-[13px] text-[#3f5245] hover:bg-[#f5f5f3]">{category}</button>)}</div></div>}
    </nav>
  );
}
