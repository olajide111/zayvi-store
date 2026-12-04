import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCollectionJsonLd, buildCollectionMetadata, collectionPagePath, COLLECTION_JSON_LD_LIMIT,
  isPublicCollection, isValidCollectionSlug,
} from "../lib/seo/collection";
import { buildSitemapEntries } from "../lib/seo/sitemap";
import { safeJsonLd } from "../lib/seo/site";
import type { SeoProduct } from "../lib/seo/product";

const origin = "https://zayvi.store";
const live = { status: "active", lifecycleStatus: "active", publicationStatus: "published", availabilityStatus: "available" };
const gb = (id: string, extra: Partial<SeoProduct> = {}): SeoProduct => ({ id, name: `Product ${id}`, price: 10, currency: "GBP", marketCode: "GB", ...live, ...extra });
const shoes = { slug: "shoes-1a2b3c", name: "Shoes", description: "Everyday shoes." };

test("slugs must be plain and cannot point at a private route", () => {
  for (const ok of ["shoes", "shoes-1a2b3c4d", "a1"]) assert.equal(isValidCollectionSlug(ok), true, ok);
  for (const bad of ["", "Shoes", "a/b", "../admin", "a b", "-x", "x".repeat(200), 5, null, "a?b=1"]) assert.equal(isValidCollectionSlug(bad), false, String(bad));
  assert.equal(collectionPagePath("shoes"), "/collections/shoes");
});

test("a collection is public only with at least one live product in that market", () => {
  assert.equal(isPublicCollection(shoes, [gb("a")], "GB"), true);
  assert.equal(isPublicCollection(shoes, [], "GB"), false);
  assert.equal(isPublicCollection(shoes, [gb("a", { status: "draft" }), gb("b", { availabilityStatus: "out_of_stock" })], "GB"), false);
  assert.equal(isPublicCollection(shoes, [gb("a")], "NG"), false, "GBP product is not live in the Nigeria market");
  assert.equal(isPublicCollection({ ...shoes, name: "  " }, [gb("a")], "GB"), false);
  assert.equal(isPublicCollection({ ...shoes, slug: "Bad Slug" }, [gb("a")], "GB"), false);
});

test("JSON-LD lists only live products, caps the list, and has no ratings or scarcity", () => {
  const products = [gb("a"), gb("hidden", { status: "draft" }), ...Array.from({ length: 80 }, (_, i) => gb(`p${i}`))];
  const ld = buildCollectionJsonLd({ collection: shoes, products, market: "GB", origin })!;
  const list = (ld.mainEntity as { itemListElement: { url: string }[]; numberOfItems: number });
  assert.equal(list.itemListElement.length, COLLECTION_JSON_LD_LIMIT);
  assert.equal(list.numberOfItems, COLLECTION_JSON_LD_LIMIT);
  assert.ok(!list.itemListElement.some((i) => i.url.includes("/product/hidden")));
  assert.equal(list.itemListElement[0].url, "https://zayvi.store/product/a?market=GB");
  const text = JSON.stringify(ld);
  for (const banned of ["aggregateRating", "ratingValue", "reviewCount", "review", "offers", "LimitedAvailability"]) assert.ok(!text.includes(banned), banned);
  assert.equal(buildCollectionJsonLd({ collection: shoes, products: [], market: "GB", origin }), null);
});

test("JSON-LD is safe to print inside a script tag", () => {
  const evil = { slug: "x", name: "</script><script>alert(1)</script>" };
  const ld = buildCollectionJsonLd({ collection: evil, products: [gb("a")], market: "GB", origin })!;
  assert.ok(!safeJsonLd(ld).includes("</script>"));
});

test("metadata is noindex when indexing is off, the collection is empty or the origin is missing", () => {
  const meta = (over: Partial<Parameters<typeof buildCollectionMetadata>[0]>) =>
    buildCollectionMetadata({ collection: shoes, products: [gb("a")], market: "GB", origin, indexing: true, ...over });
  assert.deepEqual(meta({}).robots, { index: true, follow: true });
  assert.deepEqual(meta({ indexing: false }).robots, { index: false, follow: false });
  assert.deepEqual(meta({ products: [] }).robots, { index: false, follow: false });
  assert.deepEqual(meta({ origin: null }).robots, { index: false, follow: false });
  assert.deepEqual(meta({ collection: null }).robots, { index: false, follow: false });
  const full = meta({ otherMarkets: ["NG"], defaultMarket: "GB" }) as { alternates: { canonical: string; languages: Record<string, string> } };
  assert.equal(full.alternates.canonical, "https://zayvi.store/collections/shoes-1a2b3c?market=GB");
  assert.equal(full.alternates.languages["en-NG"], "https://zayvi.store/collections/shoes-1a2b3c?market=NG");
});

test("sitemap adds only public collections, links markets by slug, and still works without collections", () => {
  const base = { origin, indexing: true, enabledMarkets: ["GB", "NG"] as ("GB" | "NG")[], defaultMarket: "GB" as const, catalogues: {} };
  assert.deepEqual(buildSitemapEntries(base).map((e) => e.url), ["https://zayvi.store/?market=GB", "https://zayvi.store/?market=NG"]);
  const ng = (id: string): SeoProduct => ({ id, name: id, price: 9000, currency: "NGN", marketCode: "NG", ...live });
  const entries = buildSitemapEntries({
    ...base,
    collections: {
      GB: [{ collection: shoes, products: [gb("a")] }, { collection: { slug: "empty", name: "Empty" }, products: [] }],
      NG: [{ collection: shoes, products: [ng("n1")] }],
    },
  });
  const urls = entries.map((e) => e.url).filter((u) => u.includes("/collections/"));
  assert.deepEqual(urls, ["https://zayvi.store/collections/shoes-1a2b3c?market=GB", "https://zayvi.store/collections/shoes-1a2b3c?market=NG"]);
  assert.equal(entries.find((e) => e.url.endsWith("shoes-1a2b3c?market=GB"))!.alternates!.languages["en-NG"], "https://zayvi.store/collections/shoes-1a2b3c?market=NG");
  assert.ok(!entries.some((e) => e.url.includes("empty")));
  assert.deepEqual(buildSitemapEntries({ ...base, indexing: false, collections: { GB: [{ collection: shoes, products: [gb("a")] }] } }), []);
});
