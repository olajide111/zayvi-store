import { NextRequest, NextResponse } from "next/server";
import { loadSeoCatalogue } from "@/lib/seo/catalogue-loader";
import { buildProductFeedXml } from "@/lib/seo/feed";
import { indexingAllowed, resolveSiteOrigin, type SeoMarket } from "@/lib/seo/site";
import { loadStorefrontMarkets } from "@/lib/storefront-market-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public product feed. Like the sitemap it stays off until the owner switches search indexing on in production. */
export async function GET(request: NextRequest) {
  const origin = resolveSiteOrigin(process.env);
  if (!indexingAllowed(process.env) || !origin) {
    return NextResponse.json({ error: "The public product feed is not enabled yet." }, { status: 404, headers: { "cache-control": "no-store" } });
  }
  const settings = await loadStorefrontMarkets();
  const requested = request.nextUrl.searchParams.get("market")?.toUpperCase();
  const market = (requested ?? settings?.defaultMarket ?? "GB") as SeoMarket;
  if (!settings || !(settings.enabledMarkets as string[]).includes(market)) {
    return NextResponse.json({ error: "Unknown market." }, { status: 404 });
  }
  const xml = buildProductFeedXml({ origin, market, products: await loadSeoCatalogue(market) });
  return new NextResponse(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=900" } });
}
