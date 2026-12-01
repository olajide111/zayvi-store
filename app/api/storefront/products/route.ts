import { NextResponse } from "next/server";
import { storefrontApiMarket } from "@/lib/storefront-market-server";
import { callZayviAwsApi } from "@/lib/aws-api";
import { marketDetails } from "@/lib/storefront-market";
import { matchesStorefrontMarket, type StorefrontProduct } from "@/lib/storefront-products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const selection = await storefrontApiMarket(url.searchParams.get("market"));
  if (selection.error) return selection.error;
  const { market } = selection;
  const { currency } = marketDetails[market];

  const result = await callZayviAwsApi(
    "/products?market=" + encodeURIComponent(market)
  );

  if (!result.ok) {
    return NextResponse.json(
      { error: "Storefront catalogue is temporarily unavailable." },
      { status: 503 }
    );
  }

  const payload = result.data as {
    source?: string;
    products?: StorefrontProduct[];
  };

  const products = (Array.isArray(payload?.products) ? payload.products : [])
    .filter(
      (product) =>
        product.status === "active" &&
        product.lifecycleStatus === "active" &&
        product.availabilityStatus === "available" &&
        Number.isFinite(Number(product.price)) &&
        matchesStorefrontMarket(product, market)
    )
    .map((product) => ({
      id: product.id,
      canonicalCode: product.canonicalCode,
      slug: product.slug,
      name: product.name,
      image: product.image,
      images: Array.isArray(product.images) ? product.images : [],
      price: Number(product.price),
      currency,
      marketCode: market,
      category: product.category,
      emoji: product.emoji,
      desc: product.desc,
      longDesc: product.longDesc,
      features: product.features,
      colors: product.colors,
      sizes: product.sizes,
      badge: product.badge,
      status: product.status,
      lifecycleStatus: product.lifecycleStatus,
      publicationStatus: product.publicationStatus,
      availabilityStatus: product.availabilityStatus,
    }));

  return NextResponse.json(
    {
      source: payload?.source || "postgresql",
      total: products.length,
      market,
      currency,
      products,
    },
    {
      headers: {
        "cache-control": "no-store",
      },
    }
  );
}
