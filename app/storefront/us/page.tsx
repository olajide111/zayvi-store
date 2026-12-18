import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import ZayviWordmark from "@/components/ZayviWordmark";
import { callZayviAwsApi } from "@/lib/aws-api";
import type { StorefrontProduct } from "@/lib/storefront-products";

export const metadata: Metadata = {
  title: "United States catalogue | Zayvi Preview",
  robots: { index: false, follow: false },
};

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export default async function UsStorefrontPreview() {
  if (process.env.VERCEL_ENV !== "preview" || process.env.ZAYVI_US_CATALOGUE_PREVIEW !== "true") notFound();
  const result = await callZayviAwsApi("/storefront/us/catalogue");
  const catalogue = result.data as { market?: string; currency?: string; products?: StorefrontProduct[] } | null;
  const products = result.ok && catalogue?.market === "US" && catalogue.currency === "USD" &&
    Array.isArray(catalogue.products)
    ? catalogue.products.filter(product =>
      product.marketCode === "US" && product.currency === "USD" && Number.isFinite(product.price) && product.price > 0
    )
    : null;

  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-9 sm:py-12">
      <ZayviWordmark />
      <header className="mt-7 max-w-2xl border-b border-[#cbd7ce] pb-6">
        <h1 className="font-serif text-4xl tracking-tight sm:text-5xl">United States catalogue</h1>
        <p className="mt-3 text-[#48594e]">Zayvi Store Preview · USD pricing · Checkout unavailable</p>
      </header>
      {products === null ? (
        <p className="mt-6" role="status">The US catalogue is temporarily unavailable.</p>
      ) : products.length === 0 ? (
        <p className="mt-6" role="status">There are no approved US offers to browse yet.</p>
      ) : (
        <ul className="mt-7 grid grid-cols-1 gap-4 min-[400px]:grid-cols-2 lg:grid-cols-3" aria-label="US products">
          {products.map(product => {
            const image = /^https:\/\//.test(product.image) || /^\/(?!\/)/.test(product.image) ? product.image : null;
            return (
              <li key={product.id} className="overflow-hidden rounded-lg border border-[#cbd7ce] bg-white">
                {image && (
                  <div className="relative aspect-[4/3] bg-[#e9efe7]">
                    <Image src={image} alt="" fill unoptimized className="object-cover"
                      sizes="(max-width: 399px) 90vw, (max-width: 1023px) 45vw, 350px" />
                  </div>
                )}
                <div className="space-y-2 p-4">
                  <p className="text-sm text-[#48594e]">{product.category}</p>
                  <h2 className="font-semibold">{product.name}</h2>
                  <p className="font-medium tabular-nums">{dollars.format(product.price)}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
