import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import PrintfulMappingTable from "../components/admin/PrintfulMappingTable";
import { HAMMY_HELD_PRODUCT_IDS, HAMMY_VARIANT_MAP, HELD_FULFILMENT_ITEMS, summariseVariantCheck, type VariantCheckResult } from "../lib/hammy-fulfilment-map";
import { HAMMY_PRINT_PRODUCTS } from "../lib/hammy-pilot";
import { PRINTFUL_PLACEMENTS, parsePrintfulCostEstimate, parsePrintfulShippingRates, parsePrintfulVariant } from "../lib/printful/printful";

test("every Hammy colour and size has exactly one mapping, and nothing extra is sellable", () => {
  const expected = HAMMY_PRINT_PRODUCTS.flatMap(product => product.colours.flatMap(colour => product.sizes.map(size => `${product.id}|${colour}|${size}`))).sort();
  const actual = HAMMY_VARIANT_MAP.map(item => `${item.productId}|${item.colour}|${item.size}`).sort();
  assert.deepEqual(actual, expected);
  assert.equal(new Set(HAMMY_VARIANT_MAP.map(item => item.sku)).size, HAMMY_VARIANT_MAP.length);
  assert.equal(new Set(HAMMY_VARIANT_MAP.map(item => item.printfulVariantId)).size, HAMMY_VARIANT_MAP.length);
});

test("each mapping carries a SKU, variant, approved artwork and a known placement; the UK is checked and Nigeria is off", () => {
  for (const item of HAMMY_VARIANT_MAP) {
    assert.match(item.sku, /^HAM-(TEE|HOO|POL|CRP|CAP|LST|SWT|RHD|OVT|BNI|CCP)-[A-Z]{3}-(XS|S|M|L|XL|2XL|OS)$/);
    assert(Number.isSafeInteger(item.printfulVariantId) && item.printfulVariantId > 0);
    assert.match(item.artworkUrl, /^https:\/\/d1a4ubvkp2b6va\.cloudfront\.net\/print-designs\/[a-z-]+\.png$/);
    assert((PRINTFUL_PLACEMENTS as readonly string[]).includes(item.placement));
    assert.equal(item.markets.GB, "check");
    assert.equal(item.markets.NG, "off");
    assert.equal(item.status, HAMMY_HELD_PRODUCT_IDS.includes(item.productId) ? "held" : "sellable");
  }
});

test("dark garments print with light ink, never navy on black", () => {
  for (const item of HAMMY_VARIANT_MAP.filter(v => /^(Black|Navy|Faded Black|Blue Jean)$/.test(v.colour) && HAMMY_HELD_PRODUCT_IDS.includes(v.productId))) {
    assert.match(item.artworkUrl, /-(white|gold)\.png$/, `${item.sku} ${item.colour}`);
  }
});

test("the unverified 2XL and unavailable items are not in the sellable range", () => {
  assert(!HAMMY_VARIANT_MAP.some(item => item.printfulVariantId === 4015));
  assert(!HAMMY_VARIANT_MAP.some(item => item.productId === "hammy-print-build-slowly-tee" && item.size === "2XL"));
  assert(!HAMMY_VARIANT_MAP.some(item => /tote|two-piece/i.test(item.printfulProduct)));
  const names = HELD_FULFILMENT_ITEMS.map(item => item.name).join(" ");
  assert.match(names, /2XL/);
  assert.match(names, /Tote/);
});

test("tested draft variants match the mapping (tee M 4012, hoodie M 5523, polo M 16773, crop M 17257, cap Stone 7859)", () => {
  const id = (sku: string) => HAMMY_VARIANT_MAP.find(item => item.sku === sku)?.printfulVariantId;
  assert.equal(id("HAM-TEE-WHT-M"), 4012);
  assert.equal(id("HAM-HOO-WHT-M"), 5523);
  assert.equal(id("HAM-POL-WHT-M"), 16773);
  assert.equal(id("HAM-CRP-PPK-M"), 17257);
  assert.equal(id("HAM-CAP-STN-OS"), 7859);
});

test("Printful responses are parsed defensively", () => {
  const variant = parsePrintfulVariant({ result: { product: { currency: "USD" }, variant: { id: 4012, name: "Tee (White / M)", in_stock: true, price: "12.25", availability_status: [{ region: "UK", status: "in_stock" }, { nope: 1 }] } } });
  assert.deepEqual(variant, { variantId: 4012, name: "Tee (White / M)", inStock: true, regions: [{ region: "UK", status: "in_stock" }], catalogPrice: 12.25, currency: "USD" });
  assert.equal(parsePrintfulVariant({ result: {} }), null);
  const rates = parsePrintfulShippingRates({ result: [{ id: "STANDARD", name: "Flat Rate", rate: "4.39", currency: "GBP", minDeliveryDays: 3, maxDeliveryDays: 5 }, { name: "bad", rate: "x" }, "junk"] });
  assert.deepEqual(rates, [{ id: "STANDARD", name: "Flat Rate", rate: 4.39, currency: "GBP", minDays: 3, maxDays: 5 }]);
  assert.deepEqual(parsePrintfulShippingRates(null), []);
  const estimate = parsePrintfulCostEstimate({ result: { costs: { currency: "GBP", subtotal: "9.20", shipping: "4.39", fulfillment_fee: "0.00", total: "13.59" } } });
  assert.equal(estimate?.total, 13.59);
  assert.equal(parsePrintfulCostEstimate({ result: {} }), null);
});

const base = (patch: Partial<VariantCheckResult>): VariantCheckResult => ({ sku: "HAM-TEE-WHT-M", market: "GB", checkedAt: "2026-12-11T12:00:00Z", variant: { inStock: true, regions: [] },
  shipping: [{ name: "Express", rate: 8, currency: "GBP", minDays: 1, maxDays: 2 }, { name: "Standard", rate: 4.39, currency: "GBP", minDays: 3, maxDays: 5 }],
  estimate: { currency: "GBP", subtotal: 9.2, shipping: 4.39, fulfilmentFee: 0.5, total: 14.09 }, problems: [], ...patch });

test("a variant is verified only when in stock, deliverable and costed with no failures", () => {
  const ok = summariseVariantCheck(base({}));
  assert.equal(ok.verified, true);
  assert.equal(ok.productionCost, 9.7);
  assert.equal(ok.cheapestShipping?.name, "Standard");
  assert.equal(summariseVariantCheck(base({ variant: { inStock: false, regions: [] } })).label, "Not available");
  assert.equal(summariseVariantCheck(base({ shipping: [] })).label, "No delivery option");
  assert.equal(summariseVariantCheck(base({ problems: ["Shipping: x"] })).label, "Check failed");
  assert.equal(summariseVariantCheck(base({ estimate: null })).verified, false);
});

test("the mapping page lists every variant, starts unchecked and keeps Nigeria off", () => {
  const html = renderToStaticMarkup(<PrintfulMappingTable />);
  assert.match(html, /UK verified: 0 of 113 variants/);
  assert.match(html, /Check all UK variants/);
  assert.match(html, /HAM-CAP-STN-OS/);
  assert.match(html, /Nigeria stays off/);
  assert.match(html, /Held out of the sellable range/);
  assert.equal((html.match(/Not checked/g) ?? []).length, 113);
});

test("the check route is admin-only, accepts only mapped SKUs and never creates an order", () => {
  const route = readFileSync("app/api/admin/printful/check-variant/route.ts", "utf8");
  assert.match(route, /hasAdminSession/);
  assert.match(route, /mappingBySku/);
  assert.doesNotMatch(route, /createPrintfulDraft|confirm=true|confirm:\s*true/);
  const lib = readFileSync("lib/printful/printful.ts", "utf8");
  assert.match(lib, /estimate-costs/);
  assert.doesNotMatch(lib.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""), /confirm\s*[=:]\s*true/);
});
