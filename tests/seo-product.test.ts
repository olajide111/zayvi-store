import assert from "node:assert/strict";
import test from "node:test";
import {
  buildProductJsonLd, buildProductMetadata, isPublicLiveProduct, schemaAvailability, type SeoProduct,
} from "../lib/seo/product";
import { safeJsonLd } from "../lib/seo/site";

type Meta = { alternates: { canonical: string; languages: Record<string, string> }; openGraph: { url: string }; robots: { index: boolean; follow: boolean } };
const origin = "https://zayvi.store";
const live: SeoProduct = {
  id: "p1", canonicalCode: "ZV-1", name: "Travel bottle", desc: "Steel bottle.", image: "/img/p1.jpg", images: ["https://cdn.example/a.jpg", "data:image/png;base64,AAAA", "javascript:alert(1)"],
  price: 12.5, currency: "GBP", marketCode: "GB", status: "active", lifecycleStatus: "active", publicationStatus: "published", availabilityStatus: "available",
};
// A product carrying fields we must never publish.
const tainted = { ...live, rating: 97, aggregateRating: { ratingValue: 4.9, reviewCount: 120 }, reviewCount: 120, soldCount: 5000, stockLeft: 2 } as SeoProduct;

test("product JSON-LD has price and currency for the market, and no rating or review data", () => {
  const data = buildProductJsonLd({ product: tainted, market: "GB", origin })!;
  const offer = data.offers as Record<string, unknown>;
  assert.equal(data["@type"], "Product");
  assert.equal(offer.price, "12.50");
  assert.equal(offer.priceCurrency, "GBP");
  assert.equal(offer.availability, "https://schema.org/InStock");
  assert.equal(data.url, "https://zayvi.store/product/p1?market=GB");
  const text = JSON.stringify(data).toLowerCase();
  for (const banned of ["rating", "review", "aggregate", "sold", "stockleft", "scarcity", "bestseller", "only "]) {
    assert.equal(text.includes(banned), false, `must not contain ${banned}`);
  }
  assert.deepEqual(data.image, ["https://zayvi.store/img/p1.jpg", "https://cdn.example/a.jpg"]);
});

test("Nigeria prices use NGN and a GBP product is refused there", () => {
  const ng = { ...live, id: "n1", price: 25000, currency: "NGN", marketCode: "NG" };
  const data = buildProductJsonLd({ product: ng, market: "NG", origin })!;
  assert.equal((data.offers as Record<string, unknown>).priceCurrency, "NGN");
  assert.equal((data.offers as Record<string, unknown>).price, "25000.00");
  assert.equal(buildProductJsonLd({ product: live, market: "NG", origin }), null);
});

test("availability only when stock data supports it; limited stock is not published", () => {
  assert.equal(schemaAvailability("available"), "https://schema.org/InStock");
  assert.equal(schemaAvailability("limited_stock"), undefined);
  assert.equal(schemaAvailability("unknown"), undefined);
  assert.equal(schemaAvailability(undefined), undefined);
});

test("non-live products produce no structured data", () => {
  for (const patch of [
    { status: "draft" }, { lifecycleStatus: "retired" }, { publicationStatus: "pending_review" },
    { availabilityStatus: "limited_stock" }, { availabilityStatus: "unknown" }, { price: 0 }, { price: Number.NaN },
  ]) {
    const product = { ...live, ...patch };
    assert.equal(isPublicLiveProduct(product, "GB"), false, JSON.stringify(patch));
    assert.equal(buildProductJsonLd({ product, market: "GB", origin }), null);
  }
});

test("product metadata: canonical, hreflang and open graph when indexing is on", () => {
  const meta = buildProductMetadata({ product: live, id: "p1", market: "GB", origin, indexing: true, otherMarketIds: { NG: "n1" }, defaultMarket: "GB" }) as Meta;
  assert.equal(meta.alternates.canonical, "https://zayvi.store/product/p1?market=GB");
  assert.equal(meta.alternates.languages["en-GB"], "https://zayvi.store/product/p1?market=GB");
  assert.equal(meta.alternates.languages["en-NG"], "https://zayvi.store/product/n1?market=NG");
  assert.equal(meta.alternates.languages["x-default"], "https://zayvi.store/product/p1?market=GB");
  assert.equal(meta.openGraph.url, meta.alternates.canonical);
  assert.deepEqual(meta.robots, { index: true, follow: true });
});

test("preview, unconfigured or non-live pages are noindex with no canonical", () => {
  const preview = buildProductMetadata({ product: live, id: "p1", market: "GB", origin, indexing: false }) as Meta;
  assert.deepEqual(preview.robots, { index: false, follow: false });
  const missing = buildProductMetadata({ product: null, id: "gone", market: "GB", origin, indexing: true }) as Meta;
  assert.deepEqual(missing.robots, { index: false, follow: false });
  assert.equal(missing.alternates, undefined);
  const noOrigin = buildProductMetadata({ product: live, id: "p1", market: "GB", origin: null, indexing: true }) as Meta;
  assert.equal(noOrigin.robots.index, false);
});

test("JSON-LD escaping cannot break out of the script tag", () => {
  const out = safeJsonLd({ name: "</script><script>alert(1)</script> & more" });
  assert.equal(out.includes("</script>"), false);
  assert.equal(out.includes("<"), false);
  assert.equal(JSON.parse(out).name, "</script><script>alert(1)</script> & more");
});
