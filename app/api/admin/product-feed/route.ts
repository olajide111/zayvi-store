import { NextRequest, NextResponse } from "next/server";
import { hasAdminSession } from "@/lib/admin-auth";
import { loadSeoCatalogue } from "@/lib/seo/catalogue-loader";
import { buildProductFeedXml } from "@/lib/seo/feed";
import { DEFAULT_SITE_ORIGIN, resolveSiteOrigin } from "@/lib/seo/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin download of the product feed, for uploading to Google Merchant Center, Meta or TikTok by hand. */
export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const market = request.nextUrl.searchParams.get("market")?.toUpperCase() === "NG" ? "NG" : "GB";
  const origin = resolveSiteOrigin(process.env) ?? DEFAULT_SITE_ORIGIN;
  const xml = buildProductFeedXml({ origin, market, products: await loadSeoCatalogue(market) });
  return new NextResponse(xml, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "content-disposition": `attachment; filename="zayvi-products-${market}.xml"`,
      "cache-control": "no-store",
    },
  });
}
