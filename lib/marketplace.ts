import type { ContentMarket } from "./storefront-content";
import { marketDetails } from "./storefront-market";
import type { StorefrontProduct } from "./storefront-products";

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
