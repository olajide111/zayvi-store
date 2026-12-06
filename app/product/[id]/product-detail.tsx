"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import SizePicker from "@/components/SizePicker";
import ProductGallery from "@/components/ProductGallery";
import CartDrawer from "@/components/CartDrawer";
import { useStorefrontBasket } from "@/hooks/useStorefrontBasket";
import { marketPath } from "@/lib/storefront-market";
import { formatDescription } from "@/lib/storefront-description";
import { cleanProductTitle, cleanProductDescription } from "@/lib/product-cleaning";
import type { ContentMarket } from "@/lib/storefront-content";
import type {
  StorefrontProduct,
  StorefrontProductsResponse,
} from "@/lib/storefront-products";

export default function ProductDetails({ id, market }: { id: string; market: ContentMarket }) {
  const shopHref = marketPath("/", market);
  const currency = market === "NG" ? "NGN" : "GBP";
  const [product, setProduct] = useState<StorefrontProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [qty, setQty] = useState(1);
  const [colorIdx, setColorIdx] = useState(0);
  const [sizeIdx, setSizeIdx] = useState(0);
  const [added, setAdded] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const basket = useStorefrontBasket(market);

  useEffect(() => {
    let cancelled = false;

    async function loadProduct() {
      try {
        const response = await fetch(`/api/storefront/products?market=${market}`, {
          cache: "no-store",
        });
        const payload = (await response.json()) as StorefrontProductsResponse & {
          error?: string;
        };

        if (!response.ok) {
          throw new Error(payload.error || "Unable to load product.");
        }

        const found = payload.products.find((item) => item.id === id) || null;

        if (!cancelled) {
          setProduct(found);
          setError(found ? "" : "Product not found.");
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to load product.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    if (id) loadProduct();

    return () => {
      cancelled = true;
    };
  }, [id, market]);

  const addToPreviewCart = () => {
    if (!product || !basket.cartHydrated) return;
    basket.addToCart(product, qty, product.colors[colorIdx]?.name, product.sizes[sizeIdx]);
    setAdded(true);
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-[#777]">
        Loading product...
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
        <h1 className="text-2xl font-semibold">{error || "Product not found"}</h1>
        <Link href={shopHref} className="text-sm font-medium underline">← Back to shop</Link>
      </div>
    );
  }

  const displayTitle = cleanProductTitle(product.name);
  const displayDesc = cleanProductDescription(product.longDesc || product.desc, 280);
  const price = new Intl.NumberFormat(market === "NG" ? "en-NG" : "en-GB", { style: "currency", currency }).format(product.price);

  return (
    <div className="min-h-screen bg-[#fafaf7] font-sans text-[#0f1f18]">
      <div className="bg-[#0c1210] px-4 py-2 text-center text-xs text-white/80">
        Zayvi Store Preview
      </div>

      <header className="sticky top-0 z-50 border-b border-[#eee] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between px-4 py-4 sm:px-8">
          <Link href={shopHref} className="font-serif text-[22px] font-medium tracking-[-0.02em]">
            ZAYVI
          </Link>
          <div className="flex items-center gap-4">
            <Link href={shopHref} className="text-sm hover:underline">Continue shopping</Link>
            <button type="button" className="text-sm font-medium" onClick={() => setCartOpen(true)}>
              Bag ({basket.cartCount})
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1280px] gap-8 px-4 py-8 sm:grid-cols-2 sm:gap-16 sm:px-8 sm:py-16">
        <div className="overflow-hidden rounded-2xl bg-[#f0f1ed]">
          <ProductGallery key={product.id} image={product.image} images={product.images} name={displayTitle}/>
        </div>

        <div className="flex flex-col pt-2 sm:pt-6">
          <div className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#6b786e]">{product.category}</div>
          <h1 className="mt-3 font-serif text-[clamp(28px,3.5vw,42px)] font-medium leading-[1.1] tracking-[-0.02em]">{displayTitle}</h1>
          <div className="mt-4 text-2xl font-medium">{price}</div>
          <p className="mt-1 text-xs text-[#6b786e]">Preview price · Delivery calculated in bag</p>

          {displayDesc && (
            <p className="mt-6 text-[15px] leading-relaxed text-[#3f5245]">{displayDesc}</p>
          )}

          {product.colors.length > 0 && (
            <div className="mt-8">
              <div className="mb-3 text-sm font-medium">Colour: {product.colors[colorIdx]?.name}</div>
              <div className="flex gap-3">
                {product.colors.map((colour, index) => (
                  <button
                    key={colour.name}
                    aria-label={colour.name}
                    aria-pressed={colorIdx === index}
                    onClick={() => { setColorIdx(index); setAdded(false); }}
                    title={colour.name}
                    className={`size-8 rounded-full border-2 ${colorIdx === index ? "border-[#0f1f18]" : "border-transparent"}`}
                    style={{ background: colour.hex }}
                  />
                ))}
              </div>
            </div>
          )}

          {product.sizes.length > 0 && (
            <div className="mt-6">
              <SizePicker sizes={product.sizes} selected={product.sizes[sizeIdx]} onSelect={(_, index) => { setSizeIdx(index); setAdded(false); }} />
            </div>
          )}

          <div className="mt-8 flex items-center gap-3">
            <div className="flex overflow-hidden rounded-lg border border-[#e4e8e2]">
              <button aria-label="Decrease quantity" disabled={qty === 1} onClick={() => { setQty(qty - 1); setAdded(false); }} className="flex size-11 items-center justify-center bg-[#f8f9f6] text-lg disabled:opacity-40">−</button>
              <span className="flex w-12 items-center justify-center font-medium">{qty}</span>
              <button aria-label="Increase quantity" disabled={qty === 20} onClick={() => { setQty(qty + 1); setAdded(false); }} className="flex size-11 items-center justify-center bg-[#f8f9f6] text-lg disabled:opacity-40">+</button>
            </div>
            <button
              disabled={!basket.cartHydrated}
              onClick={addToPreviewCart}
              className="min-h-[48px] flex-1 rounded-lg bg-[#0f1f18] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#15261e] disabled:opacity-50"
            >
              Add to bag
            </button>
          </div>

          {added && <p role="status" className="mt-3 text-sm text-[#3f5245]">Added to your bag.</p>}

          <div className="mt-10 grid grid-cols-2 gap-4 border-t border-[#eee] pt-6 text-sm text-[#3f5245]">
            <div>
              <div className="font-medium text-[#0f1f18]">Delivery</div>
              <div className="mt-1 text-xs">Calculated in your bag</div>
            </div>
            <div>
              <div className="font-medium text-[#0f1f18]">Returns</div>
              <div className="mt-1 text-xs">See returns policy</div>
            </div>
          </div>

          {product.features.length > 0 && (
            <div className="mt-8 rounded-xl border border-[#eee] bg-white p-5">
              <div className="mb-3 text-sm font-medium">Details</div>
              <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-[#3f5245]">
                {product.features.map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <CartDrawer
        cart={basket.cart}
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        onQty={basket.updateQty}
        onRemove={basket.removeFromCart}
        onCreateDraftOrder={basket.createPreviewDraftOrder}
        verifiedSubtotal={basket.verifiedSubtotal}
        pricingState={basket.pricingState}
        pricingIssue={basket.pricingIssue}
        onRetryPricing={basket.retryPricing}
        marketCode={market}
      />
    </div>
  );
}
