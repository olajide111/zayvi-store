import assert from "node:assert/strict";
import { test } from "node:test";
import {
  previewBuyerDraftKey,
  previewReceipt,
  previewBuyerDraftMaxAge,
  readPreviewBuyerDraft,
  signPreviewBuyerDraft,
} from "../lib/preview-buyer-draft";

import { checkoutUrlIsValid } from "../lib/merchant-test-checkout";

const origin = "https://preview.zayvi.store";
const orderId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const otherId = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const key = Buffer.alloc(32, 1);
const settings = {
  VERCEL: "1",
  VERCEL_ENV: "preview",
  KREDAL_MODE: "test",
  ZAYVI_PREVIEW_BUYER_HANDOFF_ENABLED: "true",
  ZAYVI_PREVIEW_BUYER_HANDOFF_KEY: key.toString("hex"),
};

test("buyer draft handoff requires the opted-in canonical Preview test environment", () => {
  const request = new Request(origin + "/api/storefront/checkout/status");
  assert.deepEqual(previewBuyerDraftKey(request, settings), key);
  for (const changed of [
    { VERCEL: undefined },
    { VERCEL_ENV: "production" },
    { KREDAL_MODE: "live" },
    { ZAYVI_PREVIEW_BUYER_HANDOFF_ENABLED: undefined },
    { ZAYVI_PREVIEW_BUYER_HANDOFF_KEY: "short" },
  ]) {
    assert.equal(previewBuyerDraftKey(request, { ...settings, ...changed }), null);
  }
  assert.equal(previewBuyerDraftKey(new Request("https://zayvi.store/api/storefront/checkout/status"), settings), null);
});

test("the UK buyer handoff uses the Square Preview configuration independently", () => {
  const env = { VERCEL: "1", VERCEL_ENV: "preview", SQUARE_MODE: "sandbox",
    SQUARE_SANDBOX_ACCESS_TOKEN: "test-token", SQUARE_SANDBOX_LOCATION_ID: "test-location" };
  const request = new Request(origin + "/api/storefront/orders", { method: "POST", headers: { origin } });
  const squareKey = previewBuyerDraftKey(request, env, "GB");
  assert.ok(squareKey);
  assert.equal(previewBuyerDraftKey(request, env), null);
  assert.equal(previewBuyerDraftKey(request, { ...env, VERCEL_ENV: "production" }, "GB"), null);
  assert.equal(previewBuyerDraftKey(request, { ...env, SQUARE_SANDBOX_ACCESS_TOKEN: undefined }, "GB"), null);
  assert.equal(previewBuyerDraftKey(new Request(request.url, { method: "POST" }), env, "GB"), null);
  const draft = signPreviewBuyerDraft(orderId, squareKey);
  assert.ok(draft);
  assert.equal(readPreviewBuyerDraft(draft, key), null);
});

test("only a same-origin draft submission can issue a buyer cookie", () => {
  for (const source of [origin, "https://other.example", null]) {
    const headers = source ? { origin: source } : undefined;
    const request = new Request(origin + "/api/storefront/orders", { method: "POST", headers });
    assert.deepEqual(previewBuyerDraftKey(request, settings), source === origin ? key : null);
  }
});

test("a buyer proof binds one order and expiry to its signing key", () => {
  const created = Date.UTC(2026, 11, 1);
  const token = signPreviewBuyerDraft(orderId, key, created);
  assert.ok(token);
  assert.equal(signPreviewBuyerDraft("unbound-order", key, created), null);
  assert.equal(readPreviewBuyerDraft(token, key, created), orderId);
  assert.equal(readPreviewBuyerDraft(token.replace(orderId, otherId), key, created), null);
  assert.equal(readPreviewBuyerDraft(token, Buffer.alloc(32, 2), created), null);
  assert.equal(readPreviewBuyerDraft(token + ".other", key, created), null);
  assert.equal(readPreviewBuyerDraft(token, key, created + previewBuyerDraftMaxAge * 1000), null);
});

test("buyer checkout accepts only approved HTTPS Kredal destinations", () => {
  assert.equal(checkoutUrlIsValid("https://pay.kredal.africa/checkout"), true);
  for (const url of [
    "https://pay.kredal.africa.example/checkout",
    "https://pay.kredal.africa@other.example/checkout",
    "https://user@pay.kredal.africa/checkout",
    "http://pay.kredal.africa/checkout",
    "https://pay.kredal.africa:444/checkout",
    "javascript:alert(1)",
  ]) assert.equal(checkoutUrlIsValid(url), false, url);
});

test("a recovered receipt shows authoritative payment status and only buyer-safe fields", () => {
  const order = {
    orderNumber: "ZV-TEST", orderStatus: "draft", paymentStatus: "unpaid",
    subtotal: 34, shippingTotal: 3.95, total: 37.95,
    customerEmail: "test@example.com",
    deliveryAddress: { countryCode: "GB", line1: "Sample street" },
    items: [{ id: "line", productName: "Bottle", quantity: 1, selectedOptions: { color: "Green" } }],
  };
  const draft = previewReceipt(order, "GB");
  assert.equal(draft?.buyerSquareCheckout, true);
  assert.deepEqual(draft?.items[0], { id: "line", name: "Bottle", qty: 1, selectedColor: "Green", selectedSize: undefined });
  assert.equal(JSON.stringify(draft).includes("example.com"), false);
  assert.equal(JSON.stringify(draft).includes("Sample street"), false);
  const paid = previewReceipt({ ...order, orderStatus: "confirmed", paymentStatus: "paid" }, "GB");
  assert.equal(paid?.paymentStatus, "paid");
  assert.equal(paid?.buyerSquareCheckout, false);
  const pending = previewReceipt({ ...order, orderStatus: "pending_payment", paymentStatus: "pending",
    deliveryAddress: { countryCode: "NG" } }, "NG");
  assert.equal(pending?.buyerTestCheckout, true);
});

test("merchant UK catalogue quotes use the chosen product and UK delivery", async () => {
  const { buildMerchantSquareQuote, parseMerchantCheckoutProduct } = await import("../lib/merchant-square-quote");
  const productId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const product = { name: "Second product", industry: "Fashion", market: "GB", fulfilment: "own_stock", price: "17.29", description: "" } as const;
  const delivery = { market: "GB", settings: { area: "London", fee: "3.50", minimumDays: 2, maximumDays: 4, revision: "revision" } } as const;
  assert.equal(parseMerchantCheckoutProduct(productId), productId);
  assert.equal(parseMerchantCheckoutProduct([productId]), null);
  const quote = buildMerchantSquareQuote("store", product, delivery, productId);
  assert.equal(quote?.productId, productId);
  assert.equal(quote?.product, "Second product");
  assert.equal(quote?.total, 2079);
  assert.equal(buildMerchantSquareQuote("store", { ...product, market: "NG" }, delivery, productId), null);
  assert.equal(buildMerchantSquareQuote("store", product, { ...delivery, market: "NG" }, productId), null);
  assert.equal(buildMerchantSquareQuote("store", undefined, delivery, productId), null);
});

test("Ola UK requires an in-stock size and records it in the paid Sandbox order line", async () => {
  const { buildMerchantSquareQuote } = await import("../lib/merchant-square-quote");
  const { parseMerchantSquareOrder, recordMerchantSquareOrder } = await import("../lib/merchant-square-orders-db");
  const { parseMerchantOrders } = await import("../lib/merchant-orders");
  const storeId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const productId = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
  const variant = { sku: "UK-TROLLEY-S", size: "Small" };
  const soldOut = { sku: "UK-TROLLEY-L", size: "Large", stock: 0 };
  const product = { market: "GB", name: "Black & White Stripe Trolley Case", price: "39.99",
    variants: [{ ...variant, stock: 2 }, soldOut] } as const;
  const delivery = { market: "GB", settings: { area: "United Kingdom", fee: "3.95", minimumDays: 2, maximumDays: 4, revision: "revision" } } as const;
  const listingProduct = { ...product, variants: [...product.variants] };
  assert.equal(buildMerchantSquareQuote(storeId, listingProduct, delivery, productId), null);
  assert.equal(buildMerchantSquareQuote(storeId, listingProduct, delivery, productId, soldOut.sku), null);
  assert.equal(buildMerchantSquareQuote(storeId, listingProduct, delivery, productId, "OTHER-SKU"), null);
  const quote = buildMerchantSquareQuote(storeId, listingProduct, delivery, productId, variant.sku);
  assert.ok(quote);
  assert.deepEqual(quote.manualVariant, variant);
  const pricedListing = { ...listingProduct, variants: [{ ...variant, stock: 2, price: "44.99", sizeNote: "20 inches" }, soldOut] };
  const pricedQuote = buildMerchantSquareQuote(storeId, pricedListing, delivery, productId, variant.sku);
  assert.equal(pricedQuote?.total, 4894);
  assert.deepEqual(pricedQuote?.manualVariant, variant);
  assert.equal(buildMerchantSquareQuote(storeId, pricedListing, delivery, productId, variant.sku, true)?.total, 4394);
  const payment = parseMerchantSquareOrder({ storeId, productId, productName: quote.product,
    squareOrderId: "square-ola-variant", paymentId: "square-test-paid", amountMinor: quote.total,
    priceMinor: quote.price, deliveryMinor: quote.shipping, manualVariant: quote.manualVariant });
  const context = {
    tenantId: "tenant", membershipId: "member", role: "owner",
    identity: { issuer: "issuer", subject: "owner", mfaVerified: true },
    store: { id: storeId, tenantId: "tenant", status: "active" as const },
  };
  let savedLine: unknown[] | undefined;
  const client = {
    async query(sql: string, params: unknown[] = []) {
      if (sql.includes("SELECT listing.product_id")) return { rows: [{
        product_id: productId, store_slug: "ola", product_slug: "merchant-draft-trolley",
      }] };
      if (sql.includes("INSERT INTO public.commerce_order_items")) savedLine = params;
      return { rows: sql.includes("INSERT INTO public.") ? [{ id: "test-order" }] : [] };
    },
    release() {},
  };
  assert.equal(await recordMerchantSquareOrder(client, context, payment), true);
  assert.equal(savedLine?.[5], variant.sku);
  assert.deepEqual(JSON.parse(String(savedLine?.[7])), { size: variant.size });
  const orders = parseMerchantOrders([{ orderNumber: "SQ-TEST-OLA", market: "GB", currency: "GBP", total: "43.94",
    orderStatus: "confirmed", paymentStatus: "paid", fulfilmentStatus: "unfulfilled", createdAt: "2026-12-20T00:00:00Z",
    preview: true, openReturns: 0, testVariants: [variant] }]);
  assert.deepEqual(orders?.[0].testVariants, [variant]);
});

test("merchant variant CSV stages changes by SKU and retains untouched sizes", async () => {
  const { parseMerchantVariantCsv, mergeMerchantVariantCsv } = await import("../lib/merchant-variant-import");
  const file = '\uFEFFSKU,Stock,Size\r\ntrolley-S,4,"Small, 20 in"\r\nTROLLEY-M,0,Medium';
  const imported = parseMerchantVariantCsv(file);
  assert.ok("variants" in imported);
  assert.deepEqual(mergeMerchantVariantCsv([
    { sku: "TROLLEY-S", size: "Small", stock: 2, price: "44.99", sizeNote: "20 inches" },
    { sku: "TROLLEY-L", size: "Large", stock: 5 },
  ], imported.variants), [
    { sku: "TROLLEY-S", size: "Small, 20 in", stock: 4, price: "44.99", sizeNote: "20 inches" },
    { sku: "TROLLEY-L", size: "Large", stock: 5 },
    { sku: "TROLLEY-M", size: "Medium", stock: 0 },
  ]);
  for (const input of [
    'size,sku,stock\nSmall,TROLLEY-S,',
    'size,sku,stock\n"Small,TROLLEY-S,3',
    'size,sku,stock\nSmall,TROLLEY-S,3,unexpected',
    'size,sku,stock\nSmall,TROLLEY-S,3\nMedium,trolley-s,0',
    'size,sku,stock\nSmall,TROLLEY-S,-1',
    'size,sku,stock',
  ]) assert.ok("error" in parseMerchantVariantCsv(input));
  assert.equal(mergeMerchantVariantCsv([{ sku: "TROLLEY-OLD", size: "Medium", stock: 5 }], imported.variants), null);
});

test("Hammy buyer checkout quotes only an active UK listing and an available mapped variant", async () => {
  const { buildHammySquareQuote } = await import("../lib/merchant-square-quote");
  const id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const variant = { sku: "HAM-CAP-LBL-OS", colour: "Light Blue", size: "One size", available: true };
  const listing = { id, name: "Steady Always dad cap", status: "active", sku: "cap", ukPrice: "32.0000",
    publication: "held", activeVariants: 1,
    details: { productSlug: "hammy-print-steady-always-cap", revision: null, description: null, variants: [variant] } };
  const delivery = { market: "GB", settings: { area: "United Kingdom", fee: "3.95", minimumDays: 2, maximumDays: 4, revision: "delivery-revision" } } as const;
  const quote = buildHammySquareQuote("hammy-store", listing, delivery, variant.sku);
  assert.equal(quote?.productId, id);
  assert.equal(quote?.total, 3595);
  assert.equal(quote?.variantSku, variant.sku);
  assert.equal(quote?.variantLabel, "Light Blue · One size");
  const fixtureQuote = buildHammySquareQuote("hammy-store", listing, { market: "GB", settings: null }, variant.sku);
  assert.equal(fixtureQuote?.shipping, 395);
  assert.equal(fixtureQuote?.area, "UK Sandbox test delivery");
  assert.equal(buildHammySquareQuote("hammy-store", listing, null, variant.sku), null);
  assert.equal(buildHammySquareQuote("hammy-store", { ...listing, status: "paused" }, delivery, variant.sku), null);
  assert.equal(buildHammySquareQuote("hammy-store", listing, { ...delivery, market: "NG" }, variant.sku), null);
  assert.equal(buildHammySquareQuote("hammy-store", listing, delivery, "HAM-CAP-OTHER"), null);
  assert.equal(buildHammySquareQuote("hammy-store", {
    ...listing, details: { ...listing.details, variants: [{ ...variant, available: false }] },
  }, delivery, variant.sku), null);
});

test("recording a Hammy Sandbox order snapshots the selected SKU and UK test delivery", async () => {
  const { parseMerchantSquareOrder, recordMerchantSquareOrder } = await import("../lib/merchant-square-orders-db");
  const storeId = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const productId = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
  const variantSku = "HAM-CAP-LBL-OS";
  const payment = parseMerchantSquareOrder({ storeId, productId, variantSku, productName: "Steady Always dad cap",
    squareOrderId: "square-order", paymentId: "square-payment", amountMinor: 3595, priceMinor: 3200, deliveryMinor: 395 });
  const context = {
    tenantId: "tenant", membershipId: "member", role: "owner",
    identity: { issuer: "issuer", subject: "owner", mfaVerified: true },
    store: { id: storeId, tenantId: "tenant", status: "active" as const },
  };
  const writes = new Map<string, unknown[]>();
  const client = {
    async query(sql: string, params: unknown[] = []) {
      if (sql.includes("SELECT listing.product_id")) return { rows: [{
        product_id: productId, store_slug: "hammy", product_slug: "hammy-print-steady-always-cap",
        variant_sku: variantSku, variant_options: { colour: "Light Blue", size: "One size" },
      }] };
      const target = /INSERT INTO public\.(commerce_[a-z_]+)/.exec(sql)?.[1];
      if (target) {
        writes.set(target, params);
        return { rows: [{ id: target }] };
      }
      return { rows: [] };
    },
    release() {},
  };
  assert.equal(await recordMerchantSquareOrder(client, context, payment), true);
  const savedAddress = JSON.parse(String(writes.get("commerce_orders")?.[9]));
  assert.equal(savedAddress.countryCode, "GB");
  assert.equal(savedAddress.postcode, "N1 1AA");
  const savedLine = writes.get("commerce_order_items");
  assert.equal(savedLine?.[5], variantSku);
  assert.deepEqual(JSON.parse(String(savedLine?.[7])), { color: "Light Blue", size: "One size" });
});

test("guest Kredal return distinguishes a resumable order from a cancelled or paid one", async () => {
  const { guestPaymentPollDelay, readGuestPaymentStatus } = await import("../lib/preview-guest-payment-status");
  const order = { orderNumber: "ZV-1", orderStatus: "pending_payment", paymentStatus: "pending" };
  assert.equal(readGuestPaymentStatus(order, "ZV-2"), null);
  assert.equal(readGuestPaymentStatus({ ...order, paymentStatus: "unknown" }, "ZV-1"), null);
  assert.equal(readGuestPaymentStatus(order, "ZV-1")?.canOpenCheckout, true);
  assert.equal(readGuestPaymentStatus({ ...order, paymentStatus: "failed" }, "ZV-1")?.canOpenCheckout, true);
  assert.equal(readGuestPaymentStatus({ ...order, paymentStatus: "failed", orderStatus: "cancelled" }, "ZV-1")?.canOpenCheckout, false);
  assert.equal(readGuestPaymentStatus({ ...order, paymentStatus: "paid" }, "ZV-1")?.canOpenCheckout, false);
  assert.equal(readGuestPaymentStatus({ ...order, orderStatus: "cancelled" }, "ZV-1")?.status, "cancelled");
  assert.equal(guestPaymentPollDelay(true, 7, true), 3000);
  assert.equal(guestPaymentPollDelay(true, 8, true), null);
  assert.equal(guestPaymentPollDelay(false, 1, true), null);
  assert.equal(guestPaymentPollDelay(true, 1, false), null);
});
