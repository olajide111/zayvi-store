import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import Page from "../app/platform/app/workspace/preview/collections/[slug]/page";
import MerchantStorefrontPreview from "../app/platform/app/workspace/preview/MerchantStorefrontPreview";
import { merchantCollections } from "../lib/merchant-preview-collections";

const [{ slug }] = merchantCollections([{ category: "Travel" }]);

test("private collection route carries the market and sends the custom Shop link back to all products", async () => {
  const element = await Page({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({ market: "NG" }) });
  assert.equal(element.type, MerchantStorefrontPreview);
  assert.deepEqual(element.props, { requestedMarket: "NG", collectionSlug: slug });
  const markup = renderToStaticMarkup(await MerchantStorefrontPreview(element.props));
  assert.match(markup, /Nigeria travel pouch/);
  assert.doesNotMatch(markup, /UK ceramic pot/);
  assert.match(markup, /href="\/platform\/app\/workspace\/preview\?market=NG#merchant-preview-collection">Shop<\/a>/);
});

test("a collection missing from the selected market returns notFound", async () => {
  await assert.rejects(
    MerchantStorefrontPreview({ requestedMarket: "GB", collectionSlug: slug }),
    { digest: "NEXT_HTTP_ERROR_FALLBACK;404" },
  );
});
