import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import MerchantOnboardingPage from "../app/platform/app/onboarding/page";
import FirstProductDraft from "../app/platform/app/workspace/FirstProductDraft";
import MerchantOnboardingView from "../app/platform/app/onboarding/MerchantOnboardingView";
import StoreOperations from "../app/platform/app/workspace/StoreOperations";
import { merchantCheckoutRoute } from "../lib/merchant-checkout-route";
import type { MerchantOrderSummary } from "../lib/merchant-orders";
import { setOnboardingSignedIn } from "./fixtures/merchant-onboarding-request";

test("explicit account entry and signup recovery remain reachable with an existing merchant session", async () => {
  setOnboardingSignedIn(true);
  try {
    for (const [query, text] of [
      [{ intent: "signup" }, /Create merchant account/],
      [{ intent: "signin" }, /Sign in to your merchant account/],
      [{ error: "registration_failed" }, /Finish account setup/],
      [{ error: "registration_authenticator_required" }, /Your email is verified/],
    ] as const) {
      assert.match(renderToStaticMarkup(await MerchantOnboardingPage({ searchParams: Promise.resolve(query) })), text);
    }
    await assert.rejects(MerchantOnboardingPage({ searchParams: Promise.resolve({}) }),
      { digest: "NEXT_REDIRECT;replace;/platform/app/workspace;307;" });
  } finally {
    setOnboardingSignedIn(false);
  }
});

test("signup recovery shows a generic message and preserves the store brief form", async () => {
  const page = await MerchantOnboardingPage({
    searchParams: Promise.resolve({ error: "registration_failed" }),
  });
  const markup = renderToStaticMarkup(page);
  assert.match(markup, /role="alert"/);
  assert.match(markup, /We couldn’t complete signup/);
  assert.match(markup, /Save store brief/);

  const returning = await MerchantOnboardingPage({
    searchParams: Promise.resolve({ error: "merchant_sign_in_failed" }),
  });
  assert.match(renderToStaticMarkup(returning), /We couldn’t complete sign-in/);

  const unavailable = await MerchantOnboardingPage({
    searchParams: Promise.resolve({ error: "merchant_unavailable" }),
  });
  const unavailableMarkup = renderToStaticMarkup(unavailable);
  assert.match(unavailableMarkup, /Merchant account access is currently unavailable in Preview/);
  assert.match(unavailableMarkup, /Save store brief/);

  const unknown = await MerchantOnboardingPage({
    searchParams: Promise.resolve({ error: ["registration_failed", "provider-details"] }),
  });
  assert.doesNotMatch(renderToStaticMarkup(unknown), /role="alert"|provider-details/);
});

test("registered store view shows the linked store, its draft status and the planning form", () => {
  const markup = renderToStaticMarkup(<MerchantOnboardingView store={{ name: "A < B", status: "draft" }} />);
  assert.match(markup, /A &lt; B/);
  assert.match(markup, /<dt>Store status<\/dt><dd>Draft<\/dd>/);
  assert.match(markup, /action="\/api\/merchant\/auth\/logout"/);
  assert.match(markup, /Open store workspace/);
  assert.match(markup, /Save store brief/);
  assert.match(markup, /This brief saves on this browser/);
  assert.doesNotMatch(markup, /Create merchant account|Sign in to your merchant account/);
});


test("Preview separates account creation, returning sign-in and browser-only store planning", () => {
  const setup = renderToStaticMarkup(<MerchantOnboardingView accountEnabled intent="signup" />);
  assert.match(setup, /action="\/api\/owner\/registration\/start" method="post"/);
  assert.match(setup, /name="storeName"/);
  assert.match(setup, /name="mode" value="resume"/);
  assert.doesNotMatch(setup, /action="\/api\/merchant\/auth\/start"/);
  const signIn = renderToStaticMarkup(<MerchantOnboardingView accountEnabled intent="signin" destination="/platform/app/workspace/catalogue" />);
  assert.match(signIn, /Sign in to your merchant account/);
  assert.match(signIn, /action="\/api\/merchant\/auth\/start\?resume=/);
  assert.doesNotMatch(signIn, /action="\/api\/owner\/registration\/start"/);
  const disabled = renderToStaticMarkup(<MerchantOnboardingView />);
  assert.doesNotMatch(disabled, /Create merchant account|Sign in to your merchant account/);
});

test("checkout routing never defaults an invalid market or product to a payment provider", () => {
  const product = "20478df8-5ad5-426d-a8a2-31462235977e";
  assert.deepEqual(merchantCheckoutRoute("GB", undefined), { kind: "checkout", market: "GB", sample: true });
  assert.deepEqual(merchantCheckoutRoute("GB", product), { kind: "checkout", market: "GB", productId: product, sample: false });
  assert.deepEqual(merchantCheckoutRoute("NG", product), { kind: "checkout", market: "NG", productId: product, sample: false });
  assert.deepEqual(merchantCheckoutRoute(undefined, undefined, "NG"), { kind: "checkout", market: "NG", sample: false });
  assert.equal(merchantCheckoutRoute("US", product, "NG").kind, "select-market");
  assert.equal(merchantCheckoutRoute(["GB", "NG"], product).kind, "select-market");
  assert.equal(merchantCheckoutRoute(undefined, product, "GB").kind, "select-product");
  assert.equal(merchantCheckoutRoute("GB", "unrecognised").kind, "select-product");
});

test("a saved first product shows an explicit unpublished confirmation and a private preview", () => {
  const markup = renderToStaticMarkup(<FirstProductDraft product={{
    name: "Travel pouch", industry: "Fashion", description: "Recycled canvas",
    market: "GB", price: "12.90", fulfilment: "own_stock",
  }} />);
  assert.match(markup, /role="status"><strong>Draft saved\.<\/strong>/);
  assert.match(markup, /Travel pouch is in your catalogue and is unpublished/);
  assert.match(markup, /£12\.90/);
  assert.match(markup, /href="\/platform\/app\/workspace\/preview\?market=GB">View buyer preview/);
  assert.doesNotMatch(markup, /Save product draft/);
});

test("seller operations excludes preview orders and reports missing shipment data", () => {
  const customerOrder: MerchantOrderSummary = {
    orderNumber: "ORDER-1", market: "NG", currency: "NGN", total: "100",
    orderStatus: "confirmed", paymentStatus: "paid", fulfilmentStatus: "processing",
    createdAt: "2026-12-05T00:00:00Z", preview: false, openReturns: 1, returns: [],
    shipments: [{ productName: "Travel pouch", quantity: 1, status: "pending", nextAction: "dispatch",
      carrier: null, trackingNumber: null, dispatchedAt: null, deliveredAt: null }],
  };
  const previewOrder = { ...customerOrder, preview: true, openReturns: 9 };
  const markup = renderToStaticMarkup(<StoreOperations orders={[customerOrder, previewOrder]} market="NG" />);
  assert.match(markup, /1 ready to dispatch · 1 open return/);
  assert.match(markup, /href="\/platform\/app\/workspace\/payments#test-checkout"/);
  assert.match(renderToStaticMarkup(<StoreOperations orders={[{ ...customerOrder, shipments: null }]} market="NG" />),
    /Dispatch count unavailable · 1 open return/);
  assert.match(renderToStaticMarkup(<StoreOperations orders={[previewOrder]} market="NG" />), /No customer orders/);
  const ukMarkup = renderToStaticMarkup(<StoreOperations orders={null} market="GB" />);
  assert.match(ukMarkup, /Order activity is temporarily unavailable/);
  assert.match(ukMarkup, /href="\/platform\/app\/workspace\/orders\?view=test">View test orders/);
  assert.doesNotMatch(ukMarkup, /Kredal Pay/);
});
