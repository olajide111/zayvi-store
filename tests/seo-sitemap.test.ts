import assert from "node:assert/strict";
import test from "node:test";
import { buildRobots, buildSitemapEntries } from "../lib/seo/sitemap";
import {
  indexingAllowed, isPrivatePath, PRIVATE_PATH_PREFIXES, resolveSiteOrigin, robotsDirective,
} from "../lib/seo/site";
import type { SeoProduct } from "../lib/seo/product";

const origin = "https://zayvi.store";
const base = { status: "active", lifecycleStatus: "active", publicationStatus: "published", availabilityStatus: "available" };
const gb = (id: string, code: string, extra: Partial<SeoProduct> = {}): SeoProduct => ({ id, canonicalCode: code, name: id, price: 10, currency: "GBP", marketCode: "GB", ...base, ...extra });
const ng = (id: string, code: string, extra: Partial<SeoProduct> = {}): SeoProduct => ({ id, canonicalCode: code, name: id, price: 9000, currency: "NGN", marketCode: "NG", ...base, ...extra });
const input = (catalogues: Record<string, SeoProduct[]>, indexing = true) => ({ origin, indexing, enabledMarkets: ["GB", "NG"] as ("GB" | "NG")[], defaultMarket: "GB" as const, catalogues });

test("sitemap lists home and live products per market with hreflang alternates", () => {
  const entries = buildSitemapEntries(input({ GB: [gb("g1", "C1")], NG: [ng("n1", "C1")] }));
  const urls = entries.map((e) => e.url);
  assert.deepEqual(urls, [
    "https://zayvi.store/?market=GB", "https://zayvi.store/?market=NG",
    "https://zayvi.store/product/g1?market=GB", "https://zayvi.store/product/n1?market=NG",
  ]);
  const product = entries.find((e) => e.url.includes("/product/g1"))!;
  assert.equal(product.alternates!.languages["en-NG"], "https://zayvi.store/product/n1?market=NG");
});

test("sitemap never lists unpublished, draft, out-of-stock or wrong-market products", () => {
  const entries = buildSitemapEntries(input({
    GB: [
      gb("ok", "A"), gb("draft", "B", { status: "draft" }), gb("held", "C", { publicationStatus: "held" }),
      gb("oos", "D", { availabilityStatus: "out_of_stock" }), gb("wrongmarket", "E", { marketCode: "NG" }), gb("wrongccy", "F", { currency: "NGN" }),
    ],
    NG: [],
  }));
  const products = entries.map((e) => e.url).filter((u) => u.includes("/product/"));
  assert.deepEqual(products, ["https://zayvi.store/product/ok?market=GB"]);
});

test("nothing private is ever listed, even if a product id tries to point at a private route", () => {
  const entries = buildSitemapEntries(input({ GB: [gb("admin", "X"), gb("preview", "Y"), gb("test-checkout", "Z"), gb("fine", "W")], NG: [] }));
  for (const entry of entries) {
    assert.equal(isPrivatePath(new URL(entry.url).pathname), false, entry.url);
    for (const prefix of PRIVATE_PATH_PREFIXES) assert.equal(new URL(entry.url).pathname.startsWith(prefix + "/"), false);
  }
  assert.ok(entries.some((e) => e.url.endsWith("/product/fine?market=GB")));
});

test("sitemap is empty when indexing is off or origin missing; single enabled market still works", () => {
  assert.deepEqual(buildSitemapEntries(input({ GB: [gb("g1", "C1")] }, false)), []);
  assert.deepEqual(buildSitemapEntries({ ...input({}), origin: null }), []);
  const only = buildSitemapEntries({ ...input({ GB: [gb("g1", "C1")] }), enabledMarkets: ["GB"] });
  assert.equal(only.length, 2);
  assert.equal(Object.keys(only[0].alternates!.languages).includes("en-NG"), false);
});

test("robots.txt blocks private areas, points to the sitemap, and blocks everything when not indexing", () => {
  const open = buildRobots({ origin, indexing: true });
  const disallow = open.rules[0].disallow;
  for (const p of ["/admin", "/api", "/checkout", "/preview", "/draft", "/sandbox", "/test", "/vendor", "/platform"]) assert.ok(disallow.includes(p), p);
  assert.equal(open.sitemap, "https://zayvi.store/sitemap.xml");
  assert.deepEqual(buildRobots({ origin, indexing: false }), { rules: [{ userAgent: "*", disallow: ["/"] }] });
  assert.deepEqual(buildRobots({ origin: null, indexing: true }).rules[0].disallow, ["/"]);
});

test("indexing is allowed only on production with the owner switch on", () => {
  assert.equal(indexingAllowed({ VERCEL_ENV: "production", ZAYVI_SEO_INDEXING: "enabled" }), true);
  assert.equal(indexingAllowed({ VERCEL_ENV: "production" }), false);
  assert.equal(indexingAllowed({ VERCEL_ENV: "preview", ZAYVI_SEO_INDEXING: "enabled" }), false);
  assert.equal(indexingAllowed({ ZAYVI_SEO_INDEXING: "enabled" }), false);
  assert.equal(indexingAllowed({ VERCEL_ENV: "production", ZAYVI_SEO_INDEXING: "enabled", ZAYVI_SITE_URL: "https://x.vercel.app" }), false);
});

test("site origin rejects preview, merchant, cognito, local and non-https origins", () => {
  assert.equal(resolveSiteOrigin({}), "https://zayvi.store");
  assert.equal(resolveSiteOrigin({ ZAYVI_SITE_URL: "https://www.example.com/" }), "https://www.example.com");
  for (const bad of ["http://zayvi.store", "https://zayvi-git-branch.vercel.app", "https://shop.auth.eu-west-2.amazoncognito.com", "https://localhost", "https://zayvi.store/shop", "https://u:p@zayvi.store", "nonsense", "https://zayvi.store:8443"]) {
    assert.equal(resolveSiteOrigin({ ZAYVI_SITE_URL: bad }), null, bad);
  }
});

test("preview, draft and sandbox pages are noindex", () => {
  for (const path of ["/admin", "/admin/themes", "/api/storefront/products", "/preview", "/draft/abc", "/checkout/test", "/sandbox", "/product/draft", "/x/test-checkout"]) {
    assert.deepEqual(robotsDirective({ path, indexing: true }), { index: false, follow: false }, path);
  }
  assert.deepEqual(robotsDirective({ path: "/product/p1", indexing: false }), { index: false, follow: false });
  assert.deepEqual(robotsDirective({ path: "/product/p1", indexing: true }), { index: true, follow: true });
});
