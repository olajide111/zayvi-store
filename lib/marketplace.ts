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

export const marketplaceSellers = {
  ola: "Ola",
  zayvi: "Zayvi Store",
} as const;

type MarketplaceSeller = keyof typeof marketplaceSellers;
type MarketplaceSort = "recommended" | "price-low" | "price-high";
export type MarketplaceQuery = {
  market?: string;
  q?: string;
  category?: string;
  seller?: string;
  sort?: string;
};

type MarketplaceCard = {
  id: string;
  name: string;
  description: string;
  category: string;
  price: number;
  href: string;
  image?: string;
  seller: MarketplaceSeller;
};

export function marketplaceBrowse(
  market: ContentMarket,
  query: MarketplaceQuery,
  houseProducts: StorefrontProduct[],
  olaListings: PublishedOlaListing[],
) {
  const cards: MarketplaceCard[] = [
    ...olaListings.filter(listing => listing.market === market).map(listing => ({
      ...listing,
      price: Number(listing.price),
      seller: "ola" as const,
      href: olaMarketplaceCheckoutHref(market, listing.id),
    })),
    ...houseProducts.filter(product => isMarketplaceProduct(product, market)).map(product => ({
      id: product.id,
      name: product.name,
      description: product.desc,
      category: product.category,
      price: product.price,
      href: marketplaceProductHref(product, market),
      image: product.image,
      seller: "zayvi" as const,
    })),
  ];
  const categories = [...new Set(cards.map(card => card.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const sellers = [...new Set(cards.map(card => card.seller))];
  const category = categories.find(value => value === query.category) ?? "";
  const seller = sellers.find(value => value === query.seller) ?? "";
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const sort: MarketplaceSort = query.sort === "price-low" || query.sort === "price-high" ? query.sort : "recommended";
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const results = cards.filter(card =>
    (!category || card.category === category) && (!seller || card.seller === seller) &&
    terms.every(term => `${card.name} ${card.category} ${card.description} ${marketplaceSellers[card.seller]}`.toLowerCase().includes(term))
  );
  if (sort !== "recommended") {
    const direction = sort === "price-low" ? 1 : -1;
    results.sort((a, b) => direction * (a.price - b.price) || a.name.localeCompare(b.name));
  }
  return { categories, sellers, results, filters: { q, category, seller, sort } };
}

export function marketplaceBrowseHref(market: ContentMarket, query: Omit<MarketplaceQuery, "market"> = {}) {
  const search = new URLSearchParams({ market });
  for (const [key, value] of Object.entries(query)) {
    if (value && !(key === "sort" && value === "recommended")) search.set(key, value);
  }
  return `/marketplace?${search}`;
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
