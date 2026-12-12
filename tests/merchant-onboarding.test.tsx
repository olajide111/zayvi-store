import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import MerchantOnboardingPage from "../app/platform/app/onboarding/page";
import FirstProductDraft from "../app/platform/app/workspace/FirstProductDraft";
import MerchantOnboardingView from "../app/platform/app/onboarding/MerchantOnboardingView";
import StoreOperations from "../app/platform/app/workspace/StoreOperations";
import type { MerchantOrderSummary } from "../lib/merchant-orders";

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


test("merchant Preview renders the protected signup and sign-in form actions only when enabled", () => {
  const preview = renderToStaticMarkup(<MerchantOnboardingView accountEnabled />);
  assert.match(preview, /action="\/api\/owner\/registration\/start" method="post"/);
  assert.match(preview, /name="storeName"/);
  assert.match(preview, /name="mode" value="resume"/);
  assert.match(preview, /class="primary">Sign in to your merchant account/);
  assert.match(preview, /action="\/api\/merchant\/auth\/start" method="post"/);
  const disabled = renderToStaticMarkup(<MerchantOnboardingView />);
  assert.doesNotMatch(disabled, /Create merchant account|Sign in to your merchant account/);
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
  const markup = renderToStaticMarkup(<StoreOperations orders={[customerOrder, previewOrder]} />);
  assert.match(markup, /1 ready to dispatch · 1 open return/);
  assert.match(markup, /href="\/platform\/app\/workspace\/payments#test-checkout"/);
  assert.match(renderToStaticMarkup(<StoreOperations orders={[{ ...customerOrder, shipments: null }]} />),
    /Dispatch count unavailable · 1 open return/);
  assert.match(renderToStaticMarkup(<StoreOperations orders={[previewOrder]} />), /No customer orders/);
  assert.match(renderToStaticMarkup(<StoreOperations orders={null} />), /Order activity is temporarily unavailable/);
});
