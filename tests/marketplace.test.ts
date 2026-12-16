import assert from "node:assert/strict";
import test from "node:test";
import { isMarketplaceProduct, marketplaceProductHref } from "../lib/marketplace";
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
