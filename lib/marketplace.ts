import type { ContentMarket } from "./storefront-content";
import { marketDetails } from "./storefront-market";
import type { StorefrontProduct } from "./storefront-products";
import { isOlaMarketplaceStore, type PublishedOlaListing } from "./marketplace-review";

export function isMarketplaceProduct(product: StorefrontProduct, market: ContentMarket) {
  return product.status === "active" &&
    product.lifecycleStatus === "active" &&
    product.publicationStatus === "published" &&
    product.availabilityStatus === "available" &&
    product.marketCode === market &&
    product.currency === marketDetails[market].currency &&
    typeof product.price === "number" &&
    Number.isFinite(product.price) && product.price > 0;
}

export function marketplaceProductHref(product: StorefrontProduct, market: ContentMarket) {
  return `/?${new URLSearchParams({ market, product: product.id })}`;
}

export function olaMarketplaceCheckoutHref(market: ContentMarket, productId: string) {
  return `/platform/app/workspace/checkout?${new URLSearchParams({ market, product: productId, channel: "marketplace" })}`;
}

/** Public listings are readable in Preview. They can be tested through the authenticated Ola checkout. */
export async function readOlaMarketplaceCheckoutListing(
  runtime: {
    readStore(token: string): Promise<{ name: string } | null>;
    marketplace: { listings(market: ContentMarket): Promise<PublishedOlaListing[]> };
  },
  token: string,
  market: ContentMarket,
  productId: string,
) {
  const store = await runtime.readStore(token);
  if (!isOlaMarketplaceStore(store?.name)) return null;
  const listings = await runtime.marketplace.listings(market);
  return listings.find(listing => listing.id === productId && listing.market === market) ?? null;
}
