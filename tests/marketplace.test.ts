import assert from "node:assert/strict";
import test from "node:test";
import { isMarketplaceProduct, marketplaceBrowse, marketplaceBrowseHref, marketplaceProductHref, olaMarketplaceCheckoutHref, readOlaMarketplaceCheckoutListing } from "../lib/marketplace";
import { merchantWorkspaceResume } from "../lib/merchant-workspace-resume";
import type { PublishedOlaListing } from "../lib/marketplace-review";
import type { StorefrontProduct } from "../lib/storefront-products";

const offer: StorefrontProduct = {
  id: "f78c1cc7-9a42-40d2-ad16-a8a2748e19f7",
  canonicalCode: "MKT-01",
  slug: "test-offer",
  name: "Test offer",
  marketCode: "NG",
  currency: "NGN",
  price: 1200,
  availabilityStatus: "available",
  publicationStatus: "published",
  lifecycleStatus: "active",
  status: "active",
  category: "Accessories",
  image: "",
  emoji: "",
  desc: "",
  longDesc: "",
  features: [],
  colors: [],
  sizes: [],
};

test("only sellable published offers in the chosen currency and market enter the marketplace", () => {
  assert(isMarketplaceProduct(offer, "NG"));
  assert(!isMarketplaceProduct(offer, "GB"));
  for (const patch of [
    { publicationStatus: "pending_review" },
    { status: "draft" },
    { currency: "GBP" },
    { marketCode: undefined },
    { availabilityStatus: "unavailable" },
    { lifecycleStatus: "archived" },
    { price: 0 },
    { price: Number.NaN },
  ]) {
    assert(!isMarketplaceProduct({ ...offer, ...patch }, "NG"), JSON.stringify(patch));
  }
});

test("opening an offer keeps its market and goes to the same seller's storefront", () => {
  const url = new URL(marketplaceProductHref(offer, "NG"), "https://preview.zayvi.store");
  assert.equal(url.pathname, "/");
  assert.equal(url.searchParams.get("market"), "NG");
  assert.equal(url.searchParams.get("product"), offer.id);
});

test("Ola's test checkout preserves the Marketplace product and market through sign-in", () => {
  const href = olaMarketplaceCheckoutHref("GB", offer.id);
  const url = new URL(href, "https://preview.zayvi.store");
  assert.equal(url.pathname, "/platform/app/workspace/checkout");
  assert.deepEqual([...url.searchParams], [["market", "GB"], ["product", offer.id], ["channel", "marketplace"]]);
  assert.equal(merchantWorkspaceResume(href), href);
  assert.equal(merchantWorkspaceResume(href + "&squareReturned=1"), undefined);
  assert.equal(merchantWorkspaceResume(olaMarketplaceCheckoutHref("GB", "different-product")), undefined);
});

test("Ola test checkout accepts only the selected published listing for that market and store", async () => {
  const listing: PublishedOlaListing = {
    id: offer.id, name: offer.name, category: offer.category, description: offer.desc, price: "12.50", market: "GB",
  };
  const runtime = {
    readStore: async (token: string) => ({ name: token }),
    marketplace: { listings: async () => [listing] },
  };
  assert.equal(await readOlaMarketplaceCheckoutListing(runtime, "Ola", "GB", listing.id), listing);
  assert.equal(await readOlaMarketplaceCheckoutListing(runtime, "Hammy Store", "GB", listing.id), null);
  assert.equal(await readOlaMarketplaceCheckoutListing(runtime, "Ola", "NG", listing.id), null);
  assert.equal(await readOlaMarketplaceCheckoutListing(runtime, "Ola", "GB", "unlisted"), null);
  const withdrawn = { ...runtime, marketplace: { listings: async () => [] } };
  assert.equal(await readOlaMarketplaceCheckoutListing(withdrawn, "Ola", "GB", listing.id), null);
});

test("Marketplace combines eligible offers and applies category, seller, search and price filters in one market", () => {
  const ola: PublishedOlaListing = {
    id: "d62c0bcd-c5a8-4946-8655-d879dc3b4eb0", name: "Raffia clutch", price: "1800",
    market: "NG", description: "Handwoven in Lagos", category: "Accessories",
  };
  const uk = { ...ola, id: "2bb6eeac-93a6-476e-a10f-e04245ffd942", market: "GB" as const };
  const fixtures = [offer, { ...offer, id: "hidden", publicationStatus: "pending_review" } satisfies StorefrontProduct];
  const browse = (query: Parameters<typeof marketplaceBrowse>[1]) => marketplaceBrowse("NG", query, fixtures, [ola, uk]);
  assert.deepEqual(browse({ sort: "price-low" }).results.map(card => card.id), [offer.id, ola.id]);
  assert.deepEqual(browse({ category: "Accessories", sort: "price-high" }).results.map(card => card.id), [ola.id, offer.id]);
  assert.deepEqual(browse({ seller: "ola", q: "lagos raffia" }).results.map(card => card.href), [
    olaMarketplaceCheckoutHref("NG", ola.id),
  ]);
  assert.deepEqual(browse({ seller: "zayvi", q: "raffia" }).results, []);
  assert.equal(marketplaceBrowseHref("NG", { q: "bag & scarf", category: "Bags & Accessories", sort: "recommended" }),
    "/marketplace?market=NG&q=bag+%26+scarf&category=Bags+%26+Accessories");
});
