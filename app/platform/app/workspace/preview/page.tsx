import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ImageIcon } from "lucide-react";
import DefaultStoreHeroFrame from "@/components/pilots/DefaultStoreHeroFrame";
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
  const marketCode = requestedMarket === "GB" || requestedMarket === "NG" ? requestedMarket : firstProduct?.market ?? "GB";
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
    <div id="merchant-preview-top" className={shop.shop}>
      <div className={shop.preview}>
        Private storefront preview · Test mode{" · "}
        <Link href="/platform/app/workspace">Back to setup</Link>
      </div>
      <nav className={shop.section} aria-label="Preview country">
        {Object.values(INITIAL_MARKETS).map(country => (
          <Link key={country.countryCode} className={shop.secondary}
            aria-current={country.countryCode === marketCode ? "page" : undefined}
            href={`/platform/app/workspace/preview?market=${country.countryCode}`}>{country.name} · {country.currency}</Link>
        ))}
      </nav>
      <PreviewBag key={marketCode}
        storeName={store.name}
        marketLabel={market ? `${market.name} · ${market.currency}` : undefined}
        cards={cards}
        navigation={sections.length > 0 && <nav className={shop.headerActions} aria-label="Store information">
          {sections.map(section => <a key={section.id} href={`#${section.id}`}>{section.title}</a>)}
        </nav>}
        hero={content?.published ? (
          <section className={`${shop.hero} ${shop.homeHero}`} aria-labelledby="merchant-preview-title">
            <div className={shop.heroCopy}>
              <h1 id="merchant-preview-title">{content.published.headline}</h1>
              <p>{content.published.intro}</p>
              <a className={shop.primary} href="#merchant-preview-collection">View collection</a>
            </div>
          </section>
        ) : (
          <DefaultStoreHeroFrame
            headingId="merchant-preview-title"
            intro={`Welcome to ${store.name}.`}
            actions={<a className={shop.primary} href="#merchant-preview-collection">View collection</a>}
            collection={null}
          />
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
