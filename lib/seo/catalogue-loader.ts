import "server-only";
import { cache } from "react";
import { callZayviAwsApi } from "../aws-api";
import type { SeoProduct } from "./product";
import type { SeoMarket } from "./site";

/**
 * Reads the public catalogue for one market from Zayvi's own API (the same
 * source the storefront uses). Returns [] on any failure, so SEO output fails
 * closed instead of listing something unverified.
 */
export const loadSeoCatalogue = cache(async (market: SeoMarket): Promise<SeoProduct[]> => {
  const result = await callZayviAwsApi(`/products?market=${encodeURIComponent(market)}`);
  if (!result.ok) return [];
  const products = (result.data as { products?: unknown } | null)?.products;
  if (!Array.isArray(products)) return [];
  return products.flatMap((raw): SeoProduct[] => {
    if (!raw || typeof raw !== "object") return [];
    const p = raw as Record<string, unknown>;
    const text = (v: unknown) => (typeof v === "string" ? v : undefined);
    if (typeof p.id !== "string" || typeof p.name !== "string") return [];
    // Copy only the fields SEO needs. Anything else (scores, ratings) is dropped here.
    return [{
      id: p.id,
      canonicalCode: text(p.canonicalCode),
      name: p.name,
      desc: text(p.desc),
      longDesc: text(p.longDesc),
      image: text(p.image),
      images: Array.isArray(p.images) ? p.images.filter((v): v is string => typeof v === "string") : undefined,
      price: Number(p.price),
      currency: text(p.currency),
      marketCode: text(p.marketCode),
      status: text(p.status),
      lifecycleStatus: text(p.lifecycleStatus),
      publicationStatus: text(p.publicationStatus),
      availabilityStatus: text(p.availabilityStatus),
    }];
  });
});
