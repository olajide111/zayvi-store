/**
 * Sitemap and robots.txt builders. Pure: they take data in and return entries.
 * Only public, live storefront pages are ever listed.
 */
import { isPublicLiveProduct, productPagePath, type SeoProduct } from "./product";
import { collectionPagePath, isPublicCollection, type SeoCollection } from "./collection";
import { hreflangAlternates, isPrivatePath, marketUrl, PRIVATE_PATH_PREFIXES, type SeoMarket } from "./site";

export type SitemapEntry = { url: string; alternates?: { languages: Record<string, string> } };

export function buildSitemapEntries(input: {
  /** Public https origin from resolveSiteOrigin, or null. */
  origin: string | null;
  indexing: boolean;
  enabledMarkets: SeoMarket[];
  defaultMarket: SeoMarket;
  /** Catalogue per market, as returned by the public catalogue. */
  catalogues: Partial<Record<SeoMarket, SeoProduct[]>>;
  /**
   * Optional. Collection pages and the products on each, per market. A collection is
   * listed only if it holds at least one live product in that market.
   */
  collections?: Partial<Record<SeoMarket, { collection: SeoCollection; products: SeoProduct[] }[]>>;
}): SitemapEntry[] {
  const { origin, indexing, enabledMarkets, defaultMarket, catalogues, collections } = input;
  if (!indexing || !origin) return [];
  const entries: SitemapEntry[] = [];

  const homePaths = Object.fromEntries(enabledMarkets.map((m) => [m, "/"])) as Partial<Record<SeoMarket, string>>;
  for (const market of enabledMarkets) {
    entries.push({
      url: marketUrl(origin, "/", market),
      alternates: { languages: hreflangAlternates(origin, homePaths, defaultMarket) },
    });
  }

  // Group the same product across markets by its canonical code (ids may differ per market).
  const groups = new Map<string, Partial<Record<SeoMarket, SeoProduct>>>();
  for (const market of enabledMarkets) {
    for (const product of catalogues[market] ?? []) {
      if (!isPublicLiveProduct(product, market)) continue;
      const key = product.canonicalCode ? `code:${product.canonicalCode}` : `id:${market}:${product.id}`;
      const group = groups.get(key) ?? {};
      group[market] = product;
      groups.set(key, group);
    }
  }
  for (const group of groups.values()) {
    const paths: Partial<Record<SeoMarket, string>> = {};
    for (const market of enabledMarkets) {
      const product = group[market];
      if (product) paths[market] = productPagePath(product.id);
    }
    const languages = hreflangAlternates(origin, paths, defaultMarket);
    for (const market of enabledMarkets) {
      const path = paths[market];
      if (path !== undefined) entries.push({ url: marketUrl(origin, path, market), alternates: { languages } });
    }
  }

  // Collection pages, grouped by slug so the same collection links across markets.
  const collectionGroups = new Map<string, Partial<Record<SeoMarket, string>>>();
  for (const market of enabledMarkets) {
    for (const { collection, products } of collections?.[market] ?? []) {
      if (!isPublicCollection(collection, products, market)) continue;
      const group = collectionGroups.get(collection.slug) ?? {};
      group[market] = collectionPagePath(collection.slug);
      collectionGroups.set(collection.slug, group);
    }
  }
  for (const paths of collectionGroups.values()) {
    const languages = hreflangAlternates(origin, paths, defaultMarket);
    for (const market of enabledMarkets) {
      const path = paths[market];
      if (path !== undefined) entries.push({ url: marketUrl(origin, path, market), alternates: { languages } });
    }
  }

  // Last line of defence: never emit a private path or a foreign origin.
  return entries.filter((entry) => {
    const url = new URL(entry.url);
    return url.origin === origin && !isPrivatePath(url.pathname);
  });
}

export type RobotsRules = {
  rules: { userAgent: string; allow?: string[]; disallow: string[] }[];
  sitemap?: string;
};

/** robots.txt content. Blocks everything unless indexing is on. */
export function buildRobots(input: { origin: string | null; indexing: boolean }): RobotsRules {
  if (!input.indexing || !input.origin) return { rules: [{ userAgent: "*", disallow: ["/"] }] };
  return {
    rules: [{ userAgent: "*", allow: ["/"], disallow: [...PRIVATE_PATH_PREFIXES] }],
    sitemap: `${input.origin}/sitemap.xml`,
  };
}
