/**
 * Collection (category) page SEO: eligibility, metadata, JSON-LD.
 * Pure helpers, not wired into any page yet (collection pages are Team One's work).
 *
 * Rules, proven by tests/seo-collection.test.ts:
 * - A collection is public only if it holds at least one live, published product
 *   in that market. Empty or thin pages are noindex and left out of the sitemap.
 * - The page lists only products that are themselves public and live.
 * - JSON-LD uses a fixed allow-list of fields. No ratings, review counts, scarcity or sales claims.
 * - The slug must be plain lowercase letters, digits and hyphens, so it cannot point at a private route.
 */
import { isPublicLiveProduct, productPagePath, type SeoProduct } from "./product";
import { hreflangAlternates, isPrivatePath, marketUrl, robotsDirective, type SeoMarket } from "./site";

export type SeoCollection = {
  /** Stable, URL-safe identifier chosen by the page owner. */
  slug: string;
  name: string;
  /** Plain text, optional. */
  description?: string;
};

/** Most products named in the structured data. Search engines do not need the whole catalogue. */
export const COLLECTION_JSON_LD_LIMIT = 50;

const SLUG = /^[a-z0-9][a-z0-9-]{0,120}$/;

export function isValidCollectionSlug(slug: unknown): slug is string {
  return typeof slug === "string" && SLUG.test(slug);
}

export function collectionPagePath(slug: string): string {
  return `/collections/${encodeURIComponent(slug)}`;
}

/** The products a collection page may show and describe. */
export function publicCollectionProducts(products: readonly SeoProduct[], market: SeoMarket): SeoProduct[] {
  return products.filter((product) => isPublicLiveProduct(product, market));
}

/** True when a collection may be indexed: valid slug, a name, and at least one public product. */
export function isPublicCollection(collection: SeoCollection, products: readonly SeoProduct[], market: SeoMarket): boolean {
  if (!isValidCollectionSlug(collection.slug) || !collection.name?.trim()) return false;
  if (isPrivatePath(collectionPagePath(collection.slug))) return false;
  return publicCollectionProducts(products, market).length > 0;
}

/** schema.org CollectionPage with an ItemList of product links, or null when not eligible. */
export function buildCollectionJsonLd(input: {
  collection: SeoCollection;
  products: readonly SeoProduct[];
  market: SeoMarket;
  origin: string;
}): Record<string, unknown> | null {
  const { collection, products, market, origin } = input;
  if (!isPublicCollection(collection, products, market)) return null;
  const url = marketUrl(origin, collectionPagePath(collection.slug), market);
  const listed = publicCollectionProducts(products, market).slice(0, COLLECTION_JSON_LD_LIMIT);
  const description = collection.description?.trim();
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: collection.name.trim(),
    ...(description ? { description } : {}),
    url,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: listed.length,
      itemListElement: listed.map((product, index) => ({
        "@type": "ListItem",
        position: index + 1,
        url: marketUrl(origin, productPagePath(product.id), market),
        name: product.name.trim(),
      })),
    },
  };
}

/** Next.js-compatible metadata for a collection page. Noindex unless indexing is on and the collection is public. */
export function buildCollectionMetadata(input: {
  collection: SeoCollection | null;
  products: readonly SeoProduct[];
  market: SeoMarket;
  origin: string | null;
  indexing: boolean;
  /** Other markets where a collection with the same slug is also public. */
  otherMarkets?: SeoMarket[];
  defaultMarket?: SeoMarket;
}) {
  const { collection, products, market, origin, indexing } = input;
  const path = collection && isValidCollectionSlug(collection.slug) ? collectionPagePath(collection.slug) : "/collections";
  const eligible = Boolean(collection && origin && isPublicCollection(collection, products, market));
  const robots = robotsDirective({ path, indexing: indexing && eligible });
  if (!collection || !origin || !eligible) return { robots };
  const paths: Partial<Record<SeoMarket, string>> = { [market]: path };
  for (const other of input.otherMarkets ?? []) paths[other] = path;
  const description = collection.description?.trim();
  return {
    title: collection.name.trim(),
    ...(description ? { description } : {}),
    alternates: {
      canonical: marketUrl(origin, path, market),
      languages: hreflangAlternates(origin, paths, input.defaultMarket ?? market),
    },
    openGraph: {
      title: collection.name.trim(),
      ...(description ? { description } : {}),
      url: marketUrl(origin, path, market),
      type: "website" as const,
    },
    robots,
  };
}
