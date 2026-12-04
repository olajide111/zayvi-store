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
