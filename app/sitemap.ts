import type { MetadataRoute } from "next";
import { loadStorefrontMarkets } from "@/lib/storefront-market-server";
import { loadSeoCatalogue } from "@/lib/seo/catalogue-loader";
import { buildSitemapEntries } from "@/lib/seo/sitemap";
import { indexingAllowed, resolveSiteOrigin, type SeoMarket } from "@/lib/seo/site";

// The catalogue changes, so the sitemap is built per request, never at build time.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = resolveSiteOrigin(process.env);
  const indexing = indexingAllowed(process.env);
  if (!indexing || !origin) return [];
  const settings = await loadStorefrontMarkets();
  if (!settings) return [];
  const enabledMarkets = settings.enabledMarkets as SeoMarket[];
  const lists = await Promise.all(enabledMarkets.map((market) => loadSeoCatalogue(market)));
  const catalogues: Partial<Record<SeoMarket, Awaited<ReturnType<typeof loadSeoCatalogue>>>> = {};
  enabledMarkets.forEach((market, index) => { catalogues[market] = lists[index]; });
  return buildSitemapEntries({
    origin,
    indexing,
    enabledMarkets,
    defaultMarket: settings.defaultMarket as SeoMarket,
    catalogues,
  });
}
