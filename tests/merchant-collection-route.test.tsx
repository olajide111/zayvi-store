import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Children, isValidElement } from "react";
import Page from "../app/platform/app/workspace/preview/collections/[slug]/page";
import MerchantStorefrontPreview from "../app/platform/app/workspace/preview/MerchantStorefrontPreview";
import MerchantThemeCatalogue from "../app/platform/app/workspace/themes/[themeId]/catalogue/page";
import MerchantThemeShop from "../app/platform/app/workspace/preview/MerchantThemeShop";
import CheckoutFrame from "../app/platform/app/workspace/checkout/CheckoutFrame";
import { declaredMerchantCollections, merchantCollectionBody, parseMerchantPreviewCopy } from "../lib/merchant-preview-content";
import { merchantCollections } from "../lib/merchant-preview-collections";
import { merchantCheckoutPreviewReturn } from "../lib/merchant-storefront-design";
import { olaArtworkOverrides, olaCollectionDesigns, olaProductPhoto } from "../lib/ola-collection-designs";
import { setBuyerPreviewCollections, setBuyerPreviewThemes, setHammyBuyerPreview, useIndependentMerchant } from "./fixtures/merchant-collection-request";
import OlaCollectionDesigns from "../app/platform/app/workspace/preview/OlaCollectionDesigns";

const [{ slug }] = merchantCollections([{ category: "Travel" }]);

test("private collection route carries the market and sends the All products link back to all products", async () => {
  const element = await Page({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({ market: "NG" }) });
  assert.equal(element.type, MerchantStorefrontPreview);
  assert.deepEqual(element.props, { query: { market: "NG" }, collectionSlug: slug });
  const markup = renderToStaticMarkup(await MerchantStorefrontPreview(element.props));
  assert.match(markup, /Nigeria travel pouch/);
  assert.doesNotMatch(markup, /UK ceramic pot/);
  assert.match(markup, /<option value="POUCH-S" disabled="">Small \(temporarily held\)<\/option>/);
  assert.match(markup, /<button[^>]*>Check availability for Small<\/button>/);
  assert.doesNotMatch(markup, /<a[^>]*>Check availability for Small<\/a>/);
  assert.match(markup, /href="\/platform\/app\/workspace\/preview\?market=NG#merchant-preview-collection">All products<\/a>/);
  assert.match(markup, /About Us/);
  assert.match(markup, /Contact Us/);
  assert.match(markup, /href="#merchant-preview-tab-befc3f06-6dc0-4a97-860e-1d59009cf243">Size guide<\/a>/);
  assert.match(markup, /Check the product measurements before buying/);
  assert.doesNotMatch(markup, /Draft tab|This must stay private/);
});

test("a collection missing from the selected market returns notFound", async () => {
  await assert.rejects(
    MerchantStorefrontPreview({ query: { market: "GB" }, collectionSlug: slug }),
    { digest: "NEXT_HTTP_ERROR_FALLBACK;404" },
  );
});

test("a theme trial keeps the real collection and published copy in the private preview", async () => {
  const markup = renderToStaticMarkup(await MerchantStorefrontPreview({
    query: { market: "NG", theme: "soho", palette: "night", font: "serif" },
    collectionSlug: slug,
  }));
  assert.match(markup, /data-theme="soho"/);
  assert.match(markup, /Theme trial/);
  assert.match(markup, /Nigeria travel pouch/);
  assert.match(markup, /market=NG&amp;theme=soho&amp;palette=night&amp;font=serif&amp;shop=collections/);
  assert.match(markup, /View published Preview/);
  assert.doesNotMatch(markup, /Draft tab|This must stay private/);
});

test("both markets can return from checkout to the collection or theme trial they came from", async () => {
  for (const { market, theme, collectionSlug } of [
    { market: "GB", theme: "camden", collectionSlug: merchantCollections([{ category: "Home" }])[0].slug },
    { market: "NG", theme: "canvas", collectionSlug: slug },
  ] as const) {
    const page = await MerchantStorefrontPreview({ query: { market, theme, view: "draft" }, collectionSlug });
    const shop = Children.toArray(page.props.children).find(child => isValidElement(child) && child.type === MerchantThemeShop);
    assert.ok(isValidElement<{ bagProducts: { id: string; checkoutHref: string }[] }>(shop));
    const product = shop.props.bagProducts.find(item => item.id === (market === "GB" ? "gb-home" : "ng-both"));
    assert.ok(product);
    const checkout = new URL(product.checkoutHref, "https://preview.example");
    const source = checkout.searchParams.get("fromPreview");
    const expected = `/platform/app/workspace/preview/collections/${collectionSlug}?market=${market}&view=draft&theme=${theme}&palette=signature&font=theme`;
    assert.equal(source, expected);
    const backHref = merchantCheckoutPreviewReturn(source, market);
    assert.equal(backHref, expected);
    const html = renderToStaticMarkup(<CheckoutFrame market={market} provider="Test" previewReturn={backHref}>Payment</CheckoutFrame>);
    assert.ok(html.includes(`href="${expected.replaceAll("&", "&amp;")}">`));
  }
});

test("checkout accepts only a canonical private Preview destination in the same market", () => {
  const preview = "/platform/app/workspace/preview?market=NG";
  const browse = `${preview}&view=draft&theme=canvas&palette=signature&font=theme&shop=collections`;
  assert.equal(merchantCheckoutPreviewReturn(browse, "NG"), browse);
  for (const value of [browse + "&market=GB", browse + "#elsewhere", browse + "&channel=marketplace", [browse, preview],
    "//example.com" + preview, "https://example.com" + preview, preview.replace("/preview", "/preview/collections/../content")]) {
    assert.equal(merchantCheckoutPreviewReturn(value, "NG"), undefined);
  }
  assert.equal(merchantCheckoutPreviewReturn(browse, "GB"), undefined);
});

test("an independent merchant can trial a theme with its own catalogue and return from checkout", async () => {
  useIndependentMerchant(true);
  setBuyerPreviewThemes({
    draft: { themeId: "camden", palette: "signature", font: "theme" },
    published: { themeId: "canvas", palette: "signature", font: "theme" },
  });
  try {
    for (const [market, theme, product, sku] of [
      ["GB", "camden", "Juniper travel pouch", "JUNIPER-S"],
      ["NG", "canvas", "Juniper canvas tote", null],
    ] as const) {
      const expected = `/platform/app/workspace/preview?market=${market}&view=draft&theme=${theme}&palette=signature&font=theme`;
      await assert.rejects(MerchantThemeCatalogue({ params: Promise.resolve({ themeId: theme }), searchParams: Promise.resolve({ market }) }),
        { digest: `NEXT_REDIRECT;replace;${expected};307;` });
      const page = await MerchantStorefrontPreview({ query: { market, theme, view: "draft" } });
      const html = renderToStaticMarkup(page);
      assert.match(html, new RegExp(`data-merchant-theme=""[^>]*data-theme="${theme}"`));
      assert.ok(html.includes(product));
      assert.doesNotMatch(html, /Ola makes travel accessories|UK ceramic pot|Nigeria travel pouch/);
      const shop = Children.toArray(page.props.children).find(child => isValidElement(child) && child.type === MerchantThemeShop);
      assert.ok(isValidElement<{ bagProducts: { sku?: string; checkoutHref: string }[] }>(shop));
      assert.equal(shop.props.bagProducts.length, 1);
      const checkout = new URL(shop.props.bagProducts[0].checkoutHref, "https://preview.example");
      assert.equal(checkout.searchParams.get("variant"), sku);
      assert.equal(merchantCheckoutPreviewReturn(checkout.searchParams.get("fromPreview"), market), expected);
    }
    const published = renderToStaticMarkup(await MerchantStorefrontPreview({ query: { market: "GB" } }));
    assert.match(published, /data-merchant-theme=""[^>]*data-theme="canvas"/);
  } finally {
    useIndependentMerchant(false);
    setBuyerPreviewThemes(null);
  }
});

test("declared collections keep their order and empty entries without duplicating accented category names", () => {
  const declared = declaredMerchantCollections([{
    id: "c7ba9e17-338a-45ca-9f03-9f47b8d7ebf4",
    title: "Collections",
    body: "Aso-Òkè\nAnkara\nPalm & Raffia\nAso Oke",
  }]);
  const catalogue = merchantCollections([{ category: "Aso Oke" }, { category: "Travel" }], declared);
  assert.deepEqual(catalogue.map(item => item.name), ["Aso-Òkè", "Ankara", "Palm & Raffia", "Travel"]);
  assert.equal(catalogue[1].slug, merchantCollections([], ["Ankara"])[0].slug);
});

test("reordered and renamed collections keep their URLs and catalogue products after being saved", async () => {
  const body = merchantCollectionBody([
    { name: "Ankara", category: "Ankara" },
    { name: "Weekend bags", category: "Travel" },
  ]);
  const copy = parseMerchantPreviewCopy({ headline: "Ola", intro: "Shop our collections.", tabs: [{
    id: "c7ba9e17-338a-45ca-9f03-9f47b8d7ebf4", title: "Collections", body,
  }] });
  assert.ok(copy?.tabs);
  setBuyerPreviewCollections(copy.tabs);
  try {
    const home = renderToStaticMarkup(await MerchantStorefrontPreview({ query: { market: "NG", shop: "collections" } }));
    assert.match(home, /Ankara<\/a>[\s\S]*Weekend bags<\/a>/);
    const detail = renderToStaticMarkup(await MerchantStorefrontPreview({ query: { market: "NG" }, collectionSlug: slug }));
    assert.match(detail, /Weekend bags/);
    assert.match(detail, /Nigeria travel pouch/);
    assert.doesNotMatch(detail, /UK ceramic pot|Marketplace-only organiser/);
  } finally {
    setBuyerPreviewCollections([]);
  }
});

test("each Ola collection renders four concepts and uses only the selected hosted artwork overrides", () => {
  assert.equal(olaCollectionDesigns.length, 11);
  for (const [, name] of olaCollectionDesigns) {
    const markup = renderToStaticMarkup(<OlaCollectionDesigns collection={name} />);
    assert.equal((markup.match(/<h3>/g) ?? []).length, 4);
    assert.doesNotMatch(markup, /Add to (bag|cart)/);
  }
  const markup = renderToStaticMarkup(<OlaCollectionDesigns collection="Ankara" artwork={"https://images.example.com/ola\nankara-2"} />);
  assert.match(markup, /https:\/\/images\.example\.com\/ola\/ankara-2\.webp/);
  assert.doesNotMatch(markup, /https:\/\/images\.example\.com\/ola\/ankara-1\.webp/);
  assert.equal(olaArtworkOverrides("http://images.example.com/ola"), null);
  assert.equal(olaArtworkOverrides("https://user@images.example.com/ola"), null);
});

test("the Adire collection links back to the real browse page and keeps the market and theme", async () => {
  const query = { market: "NG", theme: "adire", palette: "signature", font: "theme" };
  const detail = renderToStaticMarkup(await MerchantStorefrontPreview({ query, collectionSlug: slug }));
  assert.match(detail, /href="\/platform\/app\/workspace\/preview\?market=NG&amp;theme=adire[^"]*&amp;shop=collections">Back to collections/);
  const browse = renderToStaticMarkup(await MerchantStorefrontPreview({ query: { ...query, shop: "collections" } }));
  assert.match(browse, /<h1>Shop collections<\/h1>/);
  assert.match(browse, /Nigeria travel pouch/);
});

test("Ola product photos require an explicitly selected catalogue UUID", () => {
  const id = "c7ba9e17-338a-45ca-9f03-9f47b8d7ebf4";
  assert.equal(olaProductPhoto(olaArtworkOverrides(`https://images.example.com/garments\n${id}`), id),
    `https://images.example.com/garments/${id}.webp`);
  assert.equal(olaProductPhoto(olaArtworkOverrides("https://images.example.com/garments"), id), "");
});

test("Ola's private buyer previews respect the chosen channel and market", async () => {
  const own = renderToStaticMarkup(await MerchantStorefrontPreview({ query: { market: "NG", shop: "collections" } }));
  const market = renderToStaticMarkup(await MerchantStorefrontPreview({ query: { market: "NG", channel: "marketplace" } }));
  assert.match(own, /Nigeria travel pouch/);
  assert.match(own, /Both-channel luggage tag/);
  assert.doesNotMatch(own, /Marketplace-only organiser/);
  assert.match(market, /Marketplace listings preview/);
  assert.match(market, /Sold by Ola/);
  assert.match(market, /Marketplace-only organiser/);
  assert.match(market, /Both-channel luggage tag/);
  assert.match(market, /checkout\?market=NG&amp;product=ng-market/);
  assert.doesNotMatch(market, /Nigeria travel pouch|UK ceramic pot/);
  assert.doesNotMatch(market, /Check availability for/);
});

test("Hammy buyer preview offers the UK test bag for a listing with visible mapped variants", async () => {
  setHammyBuyerPreview({
    total: 1,
    listings: [{
      id: "c7ba9e17-338a-45ca-9f03-9f47b8d7ebf4", name: "Build Slowly tee",
      sku: "hammy-print-build-slowly-tee", status: "active", ukPrice: "29.5000", publication: "published", activeVariants: 2,
      details: {
        productSlug: "hammy-print-build-slowly-tee", revision: null, description: "Edited UK preview description",
        variants: [
          { sku: "HAM-TEE-ASH-S", colour: "Ash", size: "S", available: true },
          { sku: "HAM-TEE-WHT-M", colour: "White", size: "M", available: false },
        ],
      },
    }],
  });
  try {
    const markup = renderToStaticMarkup(await MerchantStorefrontPreview({ query: { market: "GB" } }));
    assert.match(markup, /Build Slowly tee/);
    assert.match(markup, /£29\.50/);
    assert.match(markup, /Edited UK preview description/);
    assert.match(markup, /Ash · S/);
    assert.match(markup, /Add to bag/);
    assert.doesNotMatch(markup, /White · M|Nigeria travel pouch/);
    setBuyerPreviewThemes({
      draft: { themeId: "camden", palette: "signature", font: "theme" },
      published: { themeId: "canvas", palette: "signature", font: "theme" },
    });
    for (const [query, layout] of [
      [{ market: "GB" }, 'data-layout="catalogue"'],
      [{ market: "NG", view: "draft" }, 'data-layout="poster"'],
    ] as const) {
      const themed = renderToStaticMarkup(await MerchantStorefrontPreview({ query }));
      assert.match(themed, new RegExp(`data-merchant-theme=""[^>]+${layout}`));
      assert.match(themed, /Hammy Store/);
      assert.match(themed, /Build Slowly tee/);
      assert.match(themed, /£29\.50/);
      assert.match(themed, /Add to bag/);
      assert.doesNotMatch(themed, /Nigeria travel pouch|market=NG|My Store - Hammy/);
    }
    const marketplace = renderToStaticMarkup(await MerchantStorefrontPreview({ query: { channel: "marketplace" } }));
    assert.doesNotMatch(marketplace, /Edited UK preview description/);
  } finally {
    setHammyBuyerPreview(null);
    setBuyerPreviewThemes(null);
  }
});

test("Ola uses the selected buyer layout while keeping the real catalogue and channel", async () => {
  setBuyerPreviewThemes({
    draft: { themeId: "camden", palette: "signature", font: "theme" },
    published: { themeId: "canvas", palette: "signature", font: "theme" },
  });
  try {
    const published = renderToStaticMarkup(await MerchantStorefrontPreview({ query: { market: "NG" } }));
    const draft = renderToStaticMarkup(await MerchantStorefrontPreview({ query: { market: "NG", view: "draft" } }));
    for (const themed of [published, draft]) {
      assert.match(themed, /data-merchant-theme=""/);
      assert.match(themed, /Nigeria travel pouch/);
      assert.match(themed, /Both-channel luggage tag/);
      assert.doesNotMatch(themed, /Marketplace-only organiser|UK ceramic pot|Hammy Store/);
    }
    assert.match(published, /data-layout="catalogue"[^>]+data-theme="canvas"/);
    assert.match(draft, /data-layout="poster"[^>]+data-theme="camden"/);
  } finally {
    setBuyerPreviewThemes(null);
  }
});
