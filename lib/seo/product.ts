/**
 * Product eligibility, product JSON-LD and product page metadata.
 *
 * Rules kept here (and proven by tests/seo-product.test.ts):
 * - Only live, published products in a market are described.
 * - Price and currency come from the market, never from guesswork.
 * - JSON-LD is built from a fixed allow-list of fields. Ratings, review counts,
 *   scarcity and sales claims are never emitted, even if the input has them.
 * - Availability is emitted only when the catalogue's own stock status says so.
 */
import { hreflangAlternates, marketCurrency, marketUrl, robotsDirective, type SeoMarket } from "./site";

/** The few catalogue fields SEO needs. Extra fields on real products are ignored. */
export type SeoProduct = {
  id: string;
  canonicalCode?: string;
  name: string;
  desc?: string;
  longDesc?: string;
  image?: string;
  images?: string[];
  price: number;
  currency?: string;
  marketCode?: string;
  status?: string;
  lifecycleStatus?: string;
  publicationStatus?: string;
  availabilityStatus?: string;
};

/** True when a product may appear in public search results for a market. */
export function isPublicLiveProduct(product: SeoProduct, market: SeoMarket): boolean {
  if (!product.id || !product.name?.trim()) return false;
  if (product.status !== "active" || product.lifecycleStatus !== "active") return false;
  if (product.publicationStatus !== "published") return false;
  if (product.availabilityStatus !== "available") return false;
  if (!Number.isFinite(product.price) || product.price <= 0) return false;
  if (product.marketCode && product.marketCode !== market) return false;
  if (product.currency && product.currency !== marketCurrency(market)) return false;
  return true;
}

/**
 * schema.org availability, only when the stock status supports it.
 * limited_stock and unknown return undefined: we do not publish scarcity.
 */
export function schemaAvailability(status: string | undefined): string | undefined {
  if (status === "available") return "https://schema.org/InStock";
  if (status === "out_of_stock" || status === "temporarily_unavailable") return "https://schema.org/OutOfStock";
  if (status === "discontinued") return "https://schema.org/Discontinued";
  return undefined;
}

function absoluteImages(origin: string, product: SeoProduct): string[] {
  const out: string[] = [];
  for (const value of [product.image, ...(product.images ?? [])]) {
    if (!value || typeof value !== "string") continue;
    try {
      const url = new URL(value, origin);
      if ((url.protocol === "https:" || url.protocol === "http:") && !out.includes(url.toString())) out.push(url.toString());
    } catch {
      /* skip unusable image */
    }
  }
  return out;
}

export function productPagePath(id: string): string {
  return `/product/${encodeURIComponent(id)}`;
}

/** schema.org Product with an Offer, or null when the product is not eligible. */
export function buildProductJsonLd(input: { product: SeoProduct; market: SeoMarket; origin: string }): Record<string, unknown> | null {
  const { product, market, origin } = input;
  if (!isPublicLiveProduct(product, market)) return null;
  const url = marketUrl(origin, productPagePath(product.id), market);
  const availability = schemaAvailability(product.availabilityStatus);
  const images = absoluteImages(origin, product);
  const description = (product.desc || product.longDesc || "").trim();
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name.trim(),
    ...(description ? { description } : {}),
    ...(images.length ? { image: images } : {}),
    ...(product.canonicalCode ? { sku: product.canonicalCode } : {}),
    url,
    offers: {
      "@type": "Offer",
      url,
      price: product.price.toFixed(2),
      priceCurrency: marketCurrency(market),
      ...(availability ? { availability } : {}),
    },
  };
}

/** Next.js-compatible metadata for a product page. Noindex unless indexing is on and the product is public. */
export function buildProductMetadata(input: {
  product: SeoProduct | null;
  id: string;
  market: SeoMarket;
  origin: string | null;
  indexing: boolean;
  /** Markets where the same product is live, mapped to that market's product id. */
  otherMarketIds?: Partial<Record<SeoMarket, string>>;
  defaultMarket?: SeoMarket;
}) {
  const { product, id, market, origin, indexing } = input;
  const path = productPagePath(id);
  const eligible = Boolean(product && origin && isPublicLiveProduct(product, market));
  const robots = robotsDirective({ path, indexing: indexing && eligible });
  if (!origin || !product || !eligible) return { robots };
  const paths: Partial<Record<SeoMarket, string>> = { [market]: path };
  for (const [code, otherId] of Object.entries(input.otherMarketIds ?? {}) as [SeoMarket, string][]) {
    if (otherId) paths[code] = productPagePath(otherId);
  }
  const description = (product.desc || product.longDesc || "").trim();
  const images = absoluteImages(origin, product);
  return {
    title: product.name.trim(),
    ...(description ? { description } : {}),
    alternates: {
      canonical: marketUrl(origin, path, market),
      languages: hreflangAlternates(origin, paths, input.defaultMarket ?? market),
    },
    openGraph: {
      title: product.name.trim(),
      ...(description ? { description } : {}),
      url: marketUrl(origin, path, market),
      type: "website" as const,
      ...(images.length ? { images } : {}),
    },
    robots,
  };
}
