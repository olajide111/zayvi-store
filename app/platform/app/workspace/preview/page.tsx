import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import MarketSwitcher from "@/components/MarketSwitcher";
import { selectStorefrontMarket, type StorefrontMarketSettings } from "@/lib/storefront-market";
import { ImageIcon } from "lucide-react";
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
        <div className={`${shop.cardPhoto} ${shop.placeholder}`}><ImageIcon size={22} aria-hidden="true" /><p>No product photo</p></div>
        <p className={shop.cardCategory}>{item.category ?? item.industry}</p>
        <h3 className={shop.cardTitle}>{item.name}</h3>
        <p className={shop.cardPrice}>{formatPrice(item.price)}</p>
        {item.description && <p>{item.description}</p>}
      </>
    ),
  }));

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
        <p role="status">{firstProduct === undefined || catalogue === null
          ? "Your catalogue is temporarily unavailable. Try again shortly."
          : "Add a product for this country to see it here."}</p>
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
