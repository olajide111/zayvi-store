import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import MarketSwitcher from "@/components/MarketSwitcher";
import { selectStorefrontMarket, type StorefrontMarketSettings } from "@/lib/storefront-market";
import shop from "@/components/pilots/default-store-shop.module.css";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { getMerchantPreviewSession } from "../../merchant-session";

import { merchantCollections } from "@/lib/merchant-preview-collections";
import { merchantMenuDestinations, merchantPreviewMenu, merchantTabAnchor } from "@/lib/merchant-preview-content";
import PreviewBag from "./PreviewBag";
import previewStyles from "./preview-bag.module.css";

export default async function MerchantStorefrontPreview({ requestedMarket, collectionSlug }: {
  requestedMarket?: string;
  collectionSlug?: string;
}) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");

  const [firstProduct, catalogue, content] = await Promise.all([
    session.runtime.firstProduct.read(session.token).catch(() => undefined),
    session.runtime.firstProduct.list(session.token).catch(() => null),
    session.runtime.content.read(session.token).catch(() => null),
  ]);
  const settings: StorefrontMarketSettings = { enabledMarkets: ["GB", "NG"], defaultMarket: firstProduct?.market ?? "GB", showSwitcher: true };
  const country = (await headers()).get("x-vercel-ip-country");
  const marketCode = selectStorefrontMarket(settings, requestedMarket, country);
  const product = firstProduct?.market === marketCode ? firstProduct : undefined;
  const additional = (catalogue ?? []).filter(item => item.market === marketCode && !item.isFirst);
  const market = INITIAL_MARKETS[marketCode];
  const formatPrice = (value: string) => new Intl.NumberFormat(market.locale, {
    style: "currency", currency: market.currency,
  }).format(Number(value));
  const firstListing = catalogue?.find(item => item.isFirst && item.market === marketCode);
  const cards = [
    ...(product ? [{ ...product, id: firstListing?.id ?? "first-product", isFirst: true }] : []),
    ...additional,
  ].map(item => ({
    id: item.id,
    name: item.name,
    category: item.category ?? item.industry,
    price: formatPrice(item.price),
    checkoutHref: item.id !== "first-product"
      ? `/platform/app/workspace/checkout?market=${marketCode}&product=${encodeURIComponent(item.id)}`
      : item.isFirst ? "/platform/app/workspace/checkout" : undefined,
    content: (
      <>
        <p className={shop.cardCategory}>{item.category ?? item.industry}</p>
        <h3 className={shop.cardTitle}>{item.name}</h3>
        <p className={shop.cardPrice}>{formatPrice(item.price)}</p>
        {item.description && <details className={previewStyles.productDetails}>
          <summary>Product details</summary>
          <p className={previewStyles.sectionCopy}>{item.description}</p>
        </details>}
      </>
    ),
  }));

  const previewPath = "/platform/app/workspace/preview";
  const homeHref = `${previewPath}?market=${marketCode}`;
  const catalogueAvailable = firstProduct !== undefined && catalogue !== null;
  const collections = catalogueAvailable ? merchantCollections(cards) : [];
  const collection = collections.find(item => item.slug === collectionSlug);
  if (catalogueAvailable && collectionSlug && !collection) notFound();
  const visibleCards = collection ? cards.filter(card => card.category === collection.name) : collectionSlug ? [] : cards;

  const otherMarketCode = marketCode === "GB" ? "NG" : "GB";
  const otherMarketHasProducts = firstProduct?.market === otherMarketCode || catalogue?.some(item => item.market === otherMarketCode);
  const published = content?.published;
  const menu = merchantPreviewMenu(published, cards.length > 0);
  const sections = [
    ...(published?.about ? [{ id: merchantMenuDestinations.about.anchor, title: merchantMenuDestinations.about.label, body: published.about }] : []),
    ...(published?.contactEmail ? [{ id: merchantMenuDestinations.contact.anchor, title: merchantMenuDestinations.contact.label, email: published.contactEmail }] : []),
    ...(published?.deliveryAndReturns ? [{ id: merchantMenuDestinations.delivery.anchor, title: merchantMenuDestinations.delivery.label, body: published.deliveryAndReturns }] : []),
    ...(published?.tabs ?? []).map(tab => ({ id: merchantTabAnchor(tab.id), title: tab.title, body: tab.body })),
  ];

  return (
    <div id="merchant-preview-top" className={`${shop.shop} ${previewStyles.previewStore}`} data-merchant-buyer-preview>
      <div className={previewStyles.toolbar}>
        <div><span>Private preview · Test mode</span><Link href="/platform/app/workspace">Back to workspace</Link></div>

      </div>
      <PreviewBag key={`${marketCode}:${collectionSlug ?? ""}`}
        storeName={store.name}
        marketLabel={market ? `${market.name} · ${market.currency}` : undefined}
        cards={visibleCards}
        marketSelector={<MarketSwitcher market={marketCode} settings={settings} previewPath={previewPath} compact />}
        menu={menu}
        useDefaultMenu={published?.menu === undefined}
        shopAllHref={collectionSlug ? `${homeHref}#merchant-preview-collection` : undefined}
        hero={(
          <section className={previewStyles.storeHero} aria-labelledby="merchant-preview-title">
            <div>
              {collectionSlug && <Link href={homeHref}>Back to storefront</Link>}
              <h1 id="merchant-preview-title">{collection?.name ?? (collectionSlug ? "Collection" : published?.headline ?? store.name)}</h1>
              {!collectionSlug && published?.intro && <p>{published.intro}</p>}
              {!collectionSlug && cards.length > 0 && <a className={shop.primary} href="#merchant-preview-collection">Shop the collection</a>}
              {!collectionSlug && collections.length > 0 && (
                <nav className={previewStyles.actions} aria-label="Collections">
                  {collections.map(item => (
                    <Link key={item.slug} className={shop.secondary} href={`${previewPath}/collections/${item.slug}?market=${marketCode}`}>
                      {item.name}
                    </Link>
                  ))}
                </nav>
              )}
            </div>
          </section>
        )}
      >
        {!catalogueAvailable ? (
          <p role="status">Your catalogue is temporarily unavailable. Try again shortly.</p>
        ) : (
          <div className={previewStyles.emptyCollection}>
            <p>No products listed for {marketCode === "GB" ? "the United Kingdom" : "Nigeria"} yet.</p>
            <div className={previewStyles.emptyActions}>
              <Link className={shop.secondary} href={`/platform/app/workspace/catalogue?market=${marketCode}#first-product`}>
                Add a product for {marketCode === "GB" ? "the UK" : "Nigeria"}
              </Link>
              {otherMarketHasProducts && <Link className={shop.secondary} href={`/platform/app/workspace/preview?market=${otherMarketCode}#merchant-preview-collection`}>
                View {otherMarketCode === "GB" ? "UK" : "Nigeria"} products
              </Link>}
            </div>
          </div>
        )}
      </PreviewBag>
      {sections.map(section => (
        <section key={section.id} id={section.id} className={`${shop.section} ${previewStyles.storeSection}`} aria-labelledby={section.id + "-title"}>
          <div className={shop.sectionHeading}><h2 id={section.id + "-title"}>{section.title}</h2></div>
          {"email" in section
            ? <a className={shop.secondary} href={`mailto:${section.email}`}>{section.email}</a>
            : <p className={previewStyles.sectionCopy}>{section.body}</p>}
        </section>
      ))}
    </div>
  );
}
