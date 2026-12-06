"use client";

import { useState } from "react";
import type { StorefrontProduct } from "@/lib/storefront-products";
import Link from "next/link";
import { cleanProductTitle } from "@/lib/product-cleaning";

type Props = {
  product: StorefrontProduct;
  onView: (p: StorefrontProduct) => void;
  onAdd: (p: StorefrontProduct, qty?: number, color?: string, size?: string) => void;
};

export default function ProductCard({ product, onView, onAdd }: Props) {
  const [imgError, setImgError] = useState(false);
  const title = cleanProductTitle(product.name);
  const currency = product.currency || (product.marketCode === "NG" ? "NGN" : "GBP");
  const price = new Intl.NumberFormat(product.marketCode === "NG" ? "en-NG" : "en-GB", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "NGN" ? 0 : 0,
  }).format(Number(product.price));
  const hasOptions = product.colors.length > 0 || product.sizes.length > 0;
  const showImage = product.image && !imgError;

  return (
    <article className="overflow-hidden rounded-2xl bg-white">
      <button type="button" onClick={() => onView(product)} className="block w-full">
        <div className="aspect-[4/5] overflow-hidden bg-[#f3f0ea]">
          {showImage ? (
            <img src={product.image} alt={title} className="h-full w-full object-cover" onError={() => setImgError(true)} />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-[#8a8478]">Image</div>
          )}
        </div>
      </button>
      <div className="px-4 pb-4 pt-3">
        <div className="text-[10px] uppercase tracking-[0.14em] text-[#8a8478]">{product.category}</div>
        <Link href={`/product/${product.id}`} className="mt-1 block font-serif text-[18px] leading-snug text-[#1a1a1a]">
          {title}
        </Link>
        <div className="mt-1 text-[15px] text-[#1a1a1a]">{price}</div>
        <button
          type="button"
          onClick={() => (hasOptions ? onView(product) : onAdd(product, 1))}
          className="mt-3 flex w-full items-center justify-between rounded-lg border border-[#e4dfd6] px-4 py-2.5 text-[13px] text-[#3a3a3a] hover:bg-[#faf8f5]"
        >
          <span>{hasOptions ? "Choose options" : "Quick shop"}</span>
          <span>›</span>
        </button>
      </div>
    </article>
  );
}
