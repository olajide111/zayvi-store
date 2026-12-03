import type { Metadata } from "next";
import ProductDetails from "./product-detail";
import { notFound } from "next/navigation";
import { resolveStorefrontMarket } from "@/lib/storefront-market-server";
import JsonLd from "@/components/seo/JsonLd";
import { loadSeoCatalogue } from "@/lib/seo/catalogue-loader";
import { buildProductJsonLd, buildProductMetadata, isPublicLiveProduct } from "@/lib/seo/product";
import { indexingAllowed, resolveSiteOrigin, type SeoMarket } from "@/lib/seo/site";

type Params = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ market?: string | string[] }>;
};

// SEO: canonical, hreflang, Open Graph and robots. Fails closed to noindex.
export async function generateMetadata({ params, searchParams }: Params): Promise<Metadata> {
  const { id } = await params;
  try {
    const { market, settings, unavailable } = await resolveStorefrontMarket((await searchParams).market);
    if (unavailable) return { robots: { index: false, follow: false } };
    const catalogues = await Promise.all(settings.enabledMarkets.map(async (m) => [m, await loadSeoCatalogue(m)] as const));
    const own = catalogues.find(([m]) => m === market)?.[1].find((p) => p.id === id) ?? null;
    const otherMarketIds: Partial<Record<SeoMarket, string>> = {};
    if (own?.canonicalCode) {
      for (const [m, list] of catalogues) {
        const match = list.find((p) => p.canonicalCode === own.canonicalCode && isPublicLiveProduct(p, m));
        if (match && m !== market) otherMarketIds[m] = match.id;
      }
    }
    return buildProductMetadata({
      product: own, id, market, origin: resolveSiteOrigin(process.env), indexing: indexingAllowed(process.env),
      otherMarketIds, defaultMarket: settings.defaultMarket,
    }) as Metadata;
  } catch {
    return { robots: { index: false, follow: false } };
  }
}

export default async function ProductPage({ params, searchParams }: Params) {
  const { id } = await params;
  const { market, unavailable } = await resolveStorefrontMarket((await searchParams).market);
  if (unavailable) notFound();

  // Structured data only when the product is public, live and indexing is on.
  const origin = resolveSiteOrigin(process.env);
  const product = origin && indexingAllowed(process.env)
    ? (await loadSeoCatalogue(market)).find((p) => p.id === id) ?? null
    : null;
  const jsonLd = origin && product ? buildProductJsonLd({ product, market, origin }) : null;

  return (
    <>
      <JsonLd data={jsonLd} />
      <ProductDetails key={`${market}:${id}`} id={id} market={market} />
    </>
  );
}
