'use client';
import Link from 'next/link';
import type {StorefrontProduct} from '@/lib/storefront-products';
import {productPath} from '@/lib/storefront-market';
import {cleanProductTitle} from '@/lib/product-cleaning';

type Props={
  onShopAll:()=>void;
  onBestSellers:()=>void;
  products?:StorefrontProduct[];
  loading?:boolean;
};

export default function Hero({onShopAll,onBestSellers,products=[],loading=false}:Props){
  const feature = products.find(p => p.image) || products[0];
  const bg = feature?.image;

  return (
    <section className="relative min-h-[78vh] sm:min-h-[86vh] overflow-hidden bg-[#0c1210]">
      {bg && (
        <div className="absolute inset-0">
          <img
            src={bg}
            alt=""
            className="h-full w-full object-cover opacity-70"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0c1210]/85 via-[#0c1210]/55 to-[#0c1210]/25" />
        </div>
      )}

      <div className="relative z-10 mx-auto flex min-h-[78vh] sm:min-h-[86vh] max-w-[1400px] items-end px-6 pb-16 sm:px-10 sm:pb-24">
        <div className="max-w-xl text-white">
          <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-white/70">
            The Zayvi Edit
          </p>
          <h1 className="mt-4 font-serif text-[clamp(42px,6.5vw,84px)] leading-[0.95] tracking-[-0.03em]">
            Everyday essentials,<br />
            <em className="font-normal italic">considered.</em>
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-white/75">
            Useful pieces. A little more character. Explore the things that make your everyday feel more like you.
          </p>
          {!loading && feature && (
            <Link
              href={productPath(feature.id, feature.marketCode)}
              className="mt-6 inline-block text-sm text-white/80 underline decoration-white/40 underline-offset-4 hover:text-white"
            >
              Featured: {cleanProductTitle(feature.name)}
            </Link>
          )}
          <div className="mt-8 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onShopAll}
              className="inline-flex min-h-[48px] items-center rounded-full bg-white px-6 text-sm font-semibold text-[#0c1210] transition-colors hover:bg-white/90"
            >
              Shop the edit
            </button>
            <button
              type="button"
              onClick={onBestSellers}
              className="inline-flex min-h-[48px] items-center rounded-full border border-white/40 bg-white/10 px-6 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
            >
              View collections
            </button>
          </div>
        </div>
      </div>

      {!loading && products.length > 1 && (
        <div className="absolute bottom-6 right-6 hidden sm:flex gap-2">
          {products.slice(0, 3).map((p) => (
            <Link
              key={p.id}
              href={productPath(p.id, p.marketCode)}
              className="h-16 w-16 overflow-hidden rounded-lg border border-white/20 bg-white/10 backdrop-blur-sm"
            >
              {p.image && <img src={p.image} alt={p.name} className="h-full w-full object-cover" />}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
