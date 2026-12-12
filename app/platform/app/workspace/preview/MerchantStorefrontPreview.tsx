import Link from "next/link";
import { headers } from "next/headers";
import type { CSSProperties } from "react";
import { resolveMerchantStorefrontDesign } from "@/lib/merchant-storefront-design";
import { notFound, redirect } from "next/navigation";
import AdireHero from "@/components/themes/AdireHero";
import MarketSwitcher from "@/components/MarketSwitcher";
import { selectStorefrontMarket, type StorefrontMarketSettings } from "@/lib/storefront-market";
import shop from "@/components/pilots/default-store-shop.module.css";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { getMerchantPreviewSession } from "../../merchant-session";

import { merchantCollections } from "@/lib/merchant-preview-collections";
import { merchantMenuDestinations, merchantPreviewMenu, merchantTabAnchor } from "@/lib/merchant-preview-content";
import PreviewBag from "./PreviewBag";
import previewStyles from "./preview-bag.module.css";

export type MerchantPreviewQuery = {
  market?: string;
  view?: string;
  theme?: string;
  palette?: string;
  font?: string;
};

export default async function MerchantStorefrontPreview({ query, collectionSlug }: {
  query: MerchantPreviewQuery;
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
  const marketCode = selectStorefrontMarket(settings, query.market, country);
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
  const isDraft = query.view === "draft" && Boolean(content?.draft);
  const copy = isDraft ? content?.draft : content?.published;
  const trial = resolveMerchantStorefrontDesign({ themeId: query.theme, palette: query.palette, font: query.font });
  const design = trial ?? resolveMerchantStorefrontDesign(copy?.design);
  const previewQuery = new URLSearchParams();
  if (isDraft) previewQuery.set("view", "draft");
  if (trial) {
    previewQuery.set("theme", trial.design.themeId);
    previewQuery.set("palette", trial.design.palette);
    previewQuery.set("font", trial.design.font);
  }
  const extraSearch = previewQuery.size ? `&${previewQuery}` : "";
  const homeHref = `${previewPath}?market=${marketCode}${extraSearch}`;
  const themeVars = design ? {
    "--preview-paper": design.appearance.colours.canvas,
    "--preview-ink": design.appearance.colours.ink,
    "--preview-accent": design.appearance.colours.accent,
    "--preview-accent-ink": design.appearance.colours.accentInk,
    "--preview-font": design.design.font === "serif" || (design.design.font === "theme" && design.theme.serif)
      ? 'Georgia, "Times New Roman", serif' : "system-ui, sans-serif",
  } as CSSProperties : undefined;
  const catalogueAvailable = firstProduct !== undefined && catalogue !== null;
  const collections = catalogueAvailable ? merchantCollections(cards) : [];
  const collection = collections.find(item => item.slug === collectionSlug);
  if (catalogueAvailable && collectionSlug && !collection) notFound();
  const visibleCards = collection ? cards.filter(card => card.category === collection.name) : collectionSlug ? [] : cards;

  const adire = design?.theme.id === "adire";
  const collectionLinks = collections.length > 0 && (
    <nav className={previewStyles.collectionLinks} aria-label="Collections">
      {collections.map(item => (
        <Link key={item.slug} aria-current={collectionSlug === item.slug ? "page" : undefined}
          href={`${previewPath}/collections/${item.slug}?market=${marketCode}${extraSearch}`}>{item.name}</Link>
      ))}
    </nav>
  );
  const otherMarketCode = marketCode === "GB" ? "NG" : "GB";
  const otherMarketHasProducts = firstProduct?.market === otherMarketCode || catalogue?.some(item => item.market === otherMarketCode);
  const menu = merchantPreviewMenu(copy, cards.length > 0);
  const sections = [
    ...(copy?.about ? [{ id: merchantMenuDestinations.about.anchor, title: merchantMenuDestinations.about.label, body: copy.about }] : []),
    ...(copy?.contactEmail ? [{ id: merchantMenuDestinations.contact.anchor, title: merchantMenuDestinations.contact.label, email: copy.contactEmail }] : []),
    ...(copy?.deliveryAndReturns ? [{ id: merchantMenuDestinations.delivery.anchor, title: merchantMenuDestinations.delivery.label, body: copy.deliveryAndReturns }] : []),
    ...(copy?.tabs ?? []).map(tab => ({ id: merchantTabAnchor(tab.id), title: tab.title, body: tab.body })),
  ];

  return (
    <div id="merchant-preview-top" className={`${shop.shop} ${previewStyles.previewStore}`} data-merchant-buyer-preview data-theme={design?.theme.id} style={themeVars}>
      <div className={previewStyles.toolbar}>
        <div>
          <span>Private Preview · {trial ? "Theme trial" : isDraft ? "Saved draft" : "Buyer view"} · Test mode</span>
          <Link href="/platform/app/workspace/content#storefront-design">Edit design</Link>
          {(isDraft || trial) && <Link href={`${previewPath}?market=${marketCode}`}>View published Preview</Link>}
        </div>
        {query.view === "draft" && !isDraft && <p role="status">There is no saved draft yet.</p>}

      </div>
      <PreviewBag key={`${marketCode}:${collectionSlug ?? ""}`}
        storeName={store.name}
        marketLabel={market ? `${market.name} · ${market.currency}` : undefined}
        cards={visibleCards}
        marketSelector={<MarketSwitcher market={marketCode} settings={settings} previewPath={previewPath} previewSearch={extraSearch} compact />}
        menu={menu}
        useDefaultMenu={copy?.menu === undefined}
        shopAllHref={collectionSlug ? `${homeHref}#merchant-preview-collection` : undefined}
        hero={adire ? (
          <AdireHero compact headline={collection?.name ?? copy?.headline ?? store.name}
            intro={collectionSlug ? undefined : copy?.intro}
            actions={<>
              {collectionSlug
                ? <Link className={previewStyles.adireReturn} href={homeHref}>Back to storefront</Link>
                : cards.length > 0 && <a className={previewStyles.adireAction} href="#merchant-preview-collection">Shop the collection</a>}
              {collectionLinks}
            </>} />
        ) : (
          <section className={previewStyles.storeHero} aria-labelledby="merchant-preview-title">
            <div>
              {collectionSlug && <Link href={homeHref}>Back to storefront</Link>}
              <h1 id="merchant-preview-title">{collection?.name ?? (collectionSlug ? "Collection" : copy?.headline ?? store.name)}</h1>
              {!collectionSlug && copy?.intro && <p>{copy.intro}</p>}
              {!collectionSlug && cards.length > 0 && <a className={shop.primary} href="#merchant-preview-collection">Shop the collection</a>}
              {!collectionSlug && collections.length > 0 && (
                <nav className={previewStyles.actions} aria-label="Collections">
                  {collections.map(item => (
                    <Link key={item.slug} className={shop.secondary} href={`${previewPath}/collections/${item.slug}?market=${marketCode}${extraSearch}`}>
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
              {otherMarketHasProducts && <Link className={shop.secondary} href={`/platform/app/workspace/preview?market=${otherMarketCode}${extraSearch}#merchant-preview-collection`}>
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
      <footer className={previewStyles.credit}>
        {adire && <div className={previewStyles.adireFooter}>
          <Link href={homeHref}>{store.name}</Link>
          {menu.length > 0 && <nav aria-label="Footer store menu">
            {menu.map(item => <a key={item.anchor} href={`#${item.anchor}`}>{item.label}</a>)}
          </nav>}
        </div>}
        <Link href="/platform">Powered by Zayvi</Link>
      </footer>
    </div>
  );
}
