import { marketDetails } from "./storefront-market";
import type { ContentMarket } from "./storefront-content";

export type ProductColor = { name: string; hex: string };

export type StorefrontProduct = {
  id: string;
  canonicalCode: string;
  slug: string;
  name: string;
  image: string;
  images?: string[];
  price: number;
  currency: string;
  marketCode?: string;
  category: string;
  emoji: string;
  desc: string;
  longDesc: string;
  features: string[];
  colors: ProductColor[];
  sizes: string[];
  badge?: string;
  status: string;
  lifecycleStatus: string;
  publicationStatus: string;
  availabilityStatus: string;
};

export type StorefrontProductsResponse = {
  source: string;
  total: number;
  products: StorefrontProduct[];
};

export function matchesStorefrontMarket(product: StorefrontProduct, market: ContentMarket) {
  return (!product.marketCode || product.marketCode === market) &&
    (!product.currency || product.currency === marketDetails[market].currency);
}
