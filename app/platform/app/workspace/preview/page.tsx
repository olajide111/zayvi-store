import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import MarketSwitcher from "@/components/MarketSwitcher";
import { selectStorefrontMarket, type StorefrontMarketSettings } from "@/lib/storefront-market";
import shop from "@/components/pilots/default-store-shop.module.css";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { getMerchantPreviewSession } from "../../merchant-session";

import PreviewBag from "./PreviewBag";
import previewStyles from "./preview-bag.module.css";

export const metadata: Metadata = { title: "Merchant storefront preview | Zayvi", robots: { index: false, follow: false } };

export default async function MerchantStorefrontPreview({ searchParams }: { searchParams: Promise<{ market?: string }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");

  const [firstProduct, catalogue, content] = await Promise.all([
    session.runtime.firstProduct.read(session.token).catch(() => undefined),
    session.runtime.firstProduct.list(session.token).catch(() => null),
    session.runtime.content.read(session.token).catch(() => null),
  ]);
  const { market: requestedMarket } = await searchParams;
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

  const otherMarketCode = marketCode === "GB" ? "NG" : "GB";
  const otherMarketHasProducts = firstProduct?.market === otherMarketCode || catalogue?.some(item => item.market === otherMarketCode);
  const published = content?.published;
  const sections = [
    ...(published?.about ? [{ id: "merchant-preview-about", title: "About", body: published.about }] : []),
    ...(published?.contactEmail ? [{ id: "merchant-preview-contact", title: "Contact", email: published.contactEmail }] : []),
    ...(published?.deliveryAndReturns ? [{ id: "merchant-preview-policies", title: "Delivery and returns", body: published.deliveryAndReturns }] : []),
  ];

  return (
    <div id="merchant-preview-top" className={`${shop.shop} ${previewStyles.previewStore}`} data-merchant-buyer-preview>
      <div className={previewStyles.toolbar}>
        <div><span>Private preview · Test mode</span><Link href="/platform/app/workspace">Back to workspace</Link></div>

      </div>
      <PreviewBag key={marketCode}
        storeName={store.name}
        marketLabel={market ? `${market.name} · ${market.currency}` : undefined}
        cards={cards}
        marketSelector={<MarketSwitcher market={marketCode} settings={settings} previewPath="/platform/app/workspace/preview" compact />}
        navigation={sections.length > 0 && <nav className={shop.headerActions} aria-label="Store information">
          {sections.map(section => <a key={section.id} href={`#${section.id}`}>{section.title}</a>)}
        </nav>}
        hero={(
          <section className={previewStyles.storeHero} aria-labelledby="merchant-preview-title">
            <div>
              <h1 id="merchant-preview-title">{published?.headline ?? store.name}</h1>
              {published?.intro && <p>{published.intro}</p>}
              {cards.length > 0 && <a className={shop.primary} href="#merchant-preview-collection">Shop the collection</a>}
            </div>
          </section>
        )}
      >
        {firstProduct === undefined || catalogue === null ? (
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
        <section key={section.id} id={section.id} className={shop.section} aria-labelledby={section.id + "-title"}>
          <div className={shop.sectionHeading}><h2 id={section.id + "-title"}>{section.title}</h2></div>
          {"email" in section
            ? <a className={shop.secondary} href={`mailto:${section.email}`}>{section.email}</a>
            : <p className={previewStyles.sectionCopy}>{section.body}</p>}
        </section>
      ))}
    </div>
  );
}
