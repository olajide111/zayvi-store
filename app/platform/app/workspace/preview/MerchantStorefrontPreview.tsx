import { merchantPreviewDestination, merchantWorkspaceSignIn } from "@/lib/merchant-workspace-resume";
import Link from "next/link";
import { ArrowUpRight, PanelsTopLeft } from "lucide-react";
import ProductVideoLink from "@/components/themes/ProductVideoLink";
import Image from "next/image";
import { headers } from "next/headers";
import type { CSSProperties } from "react";
import { flexibleStorefrontTheme, merchantDesignQuery, merchantThemeEditorHref, resolveMerchantStorefrontDesign } from "@/lib/merchant-storefront-design";
import { notFound, redirect } from "next/navigation";
import { previewVariantBagId, type MerchantVariant } from "@/lib/merchant-variants";
import MerchantThemeShop from "./MerchantThemeShop";
import { OlaCampaignCollections, OlaCampaignHero } from "./OlaPreviewCampaign";
import OlaCollectionDesigns from "./OlaCollectionDesigns";
import { isOlaCollectionStore, isOlaDesignArtworkTab, isOlaProductPhotosTab, olaArtworkOverrides, olaProductPhoto } from "@/lib/ola-collection-designs";
import MarketSwitcher from "@/components/MarketSwitcher";
import ZayviWordmark from "@/components/ZayviWordmark";
import { selectStorefrontMarket, type StorefrontMarketSettings } from "@/lib/storefront-market";
import shop from "@/components/pilots/default-store-shop.module.css";
import { parseStorefrontDesignOptions } from "@/lib/storefront-composition";
import { isOnMerchantSalesChannel } from "@/lib/merchant-first-product";
import { isHammyMerchantStore } from "@/lib/hammy-merchant-catalogue";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { getMerchantPreviewSession } from "../../merchant-session";
import MarketPicker from "@/components/MarketPicker";
import { hammyPreviewProducts } from "./hammy-preview-products";
import { checkBuyerPreviewAvailability } from "../catalogue/stock-actions";

import { merchantCategoryKey, merchantCollections } from "@/lib/merchant-preview-collections";
import { declaredMerchantCollectionEntries, isMerchantCollectionsTab, merchantMenuDestinations, merchantPreviewMenu, merchantTabAnchor } from "@/lib/merchant-preview-content";
import PreviewBag from "./PreviewBag";
import previewStyles from "./preview-bag.module.css";
import styles from "../../../platform.module.css";

export type MerchantPreviewQuery = {
  market?: string;
  channel?: string;
  view?: string;
  shop?: string;
  theme?: string;
  palette?: string;
  font?: string;
  options?: string;
};

export default async function MerchantStorefrontPreview({ query, collectionSlug }: {
  query: MerchantPreviewQuery;
  collectionSlug?: string;
}) {
  const session = await getMerchantPreviewSession();
  const signIn = merchantWorkspaceSignIn(merchantPreviewDestination(collectionSlug, query.market, query.shop));
  if (!session?.token) redirect(signIn);

  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect(signIn + "&error=merchant_sign_in_failed");

  const isHammy = isHammyMerchantStore(store);
  const [firstProduct, catalogue, content, hammyCatalogue] = await Promise.all([
    session.runtime.firstProduct.read(session.token).catch(() => undefined),
    session.runtime.firstProduct.list(session.token).catch(() => null),
    session.runtime.content.read(session.token).catch(() => null),
    isHammy && query.channel !== "marketplace" ? session.runtime.firstProduct.readHammy(session.token).catch(() => null) : null,
  ]);
  const isOla = isOlaCollectionStore(store);
  const isDraft = query.view === "draft" && Boolean(content?.draft);
  const copy = isDraft ? content?.draft : content?.published;
  const photos = olaArtworkOverrides(isOla ? copy?.tabs?.find(tab => isOlaProductPhotosTab(tab.title))?.body : undefined);
  const settings: StorefrontMarketSettings = isHammy
    ? { enabledMarkets: ["GB"], defaultMarket: "GB", showSwitcher: false }
    : { enabledMarkets: ["GB", "NG"], defaultMarket: firstProduct?.market ?? "GB", showSwitcher: true };
  const country = (await headers()).get("x-vercel-ip-country");
  const marketCode = selectStorefrontMarket(settings, query.market, country);
  const channel = query.channel === "marketplace" ? "marketplace" : "storefront";
  const trial = channel === "marketplace" || (!isOla && query.theme === flexibleStorefrontTheme.id) ? null : resolveMerchantStorefrontDesign({
    themeId: query.theme, palette: query.palette ?? "signature", font: query.font ?? "theme", ...parseStorefrontDesignOptions(query.options),
  });
  const design = trial ?? resolveMerchantStorefrontDesign(copy?.design);
  const previewQuery = new URLSearchParams();
  if (isDraft) previewQuery.set("view", "draft");
  if (trial) {
    for (const [key, value] of merchantDesignQuery(trial.design)) previewQuery.set(key, value);
  }
  const extraSearch = previewQuery.size ? `&${previewQuery}` : "";
  const previewPath = "/platform/app/workspace/preview";
  const homeHref = `${previewPath}?market=${marketCode}${extraSearch}`;
  const browseHref = `${homeHref}&shop=collections`;
  const browseCollections = !collectionSlug && query.shop === "collections";
  const collectionHref = (slug: string) => `${previewPath}/collections/${slug}?market=${marketCode}${extraSearch}`;
  const checkoutSource = channel === "storefront" && (collectionSlug || browseCollections || extraSearch)
    ? `&fromPreview=${encodeURIComponent(collectionSlug ? collectionHref(collectionSlug) : browseCollections ? browseHref : homeHref)}` : "";
  const matchingDrafts = (catalogue ?? []).filter(item =>
    item.market === marketCode && isOnMerchantSalesChannel(item.salesChannel, channel)
  );
  const product = !catalogue && firstProduct?.market === marketCode &&
    isOnMerchantSalesChannel(firstProduct.salesChannel, channel) ? firstProduct : undefined;
  const market = INITIAL_MARKETS[marketCode];
  const formatPrice = (value: string) => new Intl.NumberFormat(market.locale, {
    style: "currency", currency: market.currency,
  }).format(Number(value));
  const draftCards = [
    ...(product ? [{ ...product, id: "first-product", isFirst: true, previewStock: undefined, previewStockTotals: undefined }] : []),
    ...matchingDrafts,
  ].map(item => {
    const image = olaProductPhoto(photos, item.id);
    const checkoutHref = item.id !== "first-product"
      ? `/platform/app/workspace/checkout?market=${marketCode}&product=${encodeURIComponent(item.id)}${checkoutSource}`
      : item.isFirst ? "/platform/app/workspace/checkout" : undefined;
    const merchantVariants = item.variants?.map(variant => {
      const availability = item.previewStock?.[variant.sku];
      if (!availability) return variant;
      const held = availability === "held" && checkoutHref && item.id !== "first-product" && channel === "storefront";
      return { ...variant, stock: 0, ...(held ? isOla
        ? { stockCheck: checkBuyerPreviewAvailability.bind(null, marketCode, item.id, variant.sku),
          stockCheckAt: item.previewStockTotals?.[variant.sku]?.nextHoldExpiry }
        : { stockCheckHref: `${checkoutHref}&variant=${encodeURIComponent(variant.sku)}` } : {}) };
    });
    return {
      id: item.id,
      name: item.name,
      category: item.category ?? item.industry,
      price: formatPrice(item.price),
      themeProduct: {
        id: item.id, name: item.name, category: item.category ?? item.industry,
        price: Number(item.price), currency: market.currency, description: item.description ?? "", image, videoUrl: item.videoUrl, brand: item.brand, merchantVariants,
      },
      checkoutHref,
      content: (
        <>
          {image && <Image src={image} unoptimized referrerPolicy="no-referrer" alt={item.name} width={400} height={500} className={previewStyles.merchantProductPhoto} />}
          <p className={shop.cardCategory}>{item.category ?? item.industry}</p>
          <h3 className={shop.cardTitle}>{item.name}</h3>
          {item.brand && <p className={shop.cardCategory}>{item.brand}</p>}
          <p className={shop.cardPrice}>{formatPrice(item.price)}</p>
          {item.description && <details className={previewStyles.productDetails}>
            <summary>Product details</summary>
            <p className={previewStyles.sectionCopy}>{item.description}</p>
          </details>}
          <ProductVideoLink href={item.videoUrl} />
        </>
      ),
    };
  });

  const hammyCards = hammyPreviewProducts(hammyCatalogue?.listings ?? []).map(themeProduct => {
    const { id, name, image, category, description, variantLabels } = themeProduct;
    const price = formatPrice(String(themeProduct.price));
    return {
      id, name, category,
      price,
      previewNote: "Currently unavailable",
      checkoutHref: variantLabels.length ? `/platform/app/workspace/checkout?market=GB&product=${id}&hammy=1${checkoutSource}` : undefined,
      themeProduct,
      content: (
        <>
          <Image src={image} unoptimized alt={name} width={400} height={500} className={previewStyles.merchantProductPhoto} />
          <p className={shop.cardCategory}>{category}</p>
          <h3 className={shop.cardTitle}>{name}</h3>
          <p className={shop.cardPrice}>{price}</p>
          {description && <p className={previewStyles.sectionCopy}>{description}</p>}
          {variantLabels.length > 0 && <details className={previewStyles.productDetails}>
            <summary>Available colours and sizes</summary>
            <ul>{variantLabels.map(label => <li key={label}>{label}</li>)}</ul>
          </details>}
        </>
      ),
    };
  });
  const cards = [...hammyCards, ...draftCards];
  const bagProducts = cards.flatMap(({ themeProduct, price, checkoutHref }) => {
    if (!checkoutHref) return [];
    const { id, name, currency } = themeProduct;
    const variants: MerchantVariant[] | undefined = "merchantVariants" in themeProduct ? themeProduct.merchantVariants : undefined;
    const base = { id, name, price: themeProduct.price, formattedPrice: price, currency, checkoutHref };
    if (!variants?.length) return [base];
    if (id === "first-product") return [];
    return variants.filter(variant => variant.stock > 0).map(({ sku, size, price: sizePrice }) => ({
      ...base, id: previewVariantBagId(id, sku), sku, size,
      ...(sizePrice ? { price: Number(sizePrice), formattedPrice: formatPrice(sizePrice) } : {}),
      checkoutHref: `${checkoutHref}&variant=${encodeURIComponent(sku)}`,
    }));
  });
  if (channel === "marketplace") {
    return (
      <main className={styles.innerPage}>
        <Link className={styles.textLink} href="/platform/app/workspace/catalogue">Back to Catalogue</Link>
        <h1>Marketplace listings preview</h1>
        <p className={styles.lead}>Private preview for {store.name}. Products here are drafts awaiting publication.</p>
        <div className={styles.actions}>
          <MarketPicker action={previewPath} market={marketCode} markets={settings.enabledMarkets} label="Preview market" fields={{ channel: "marketplace" }} />
          <Link className={styles.textLink} href={`${previewPath}?market=${marketCode}&shop=collections`}>Own storefront preview</Link>
        </div>
        {catalogue === null ? <p role="status">The product catalogue is unavailable.</p>
          : cards.length === 0 ? <p>No drafts are assigned to Marketplace in this market.</p>
          : <div className={shop.grid}>
              {cards.map(card => (
                <article key={card.id} className={styles.onboardingForm}>
                  {card.content}
                  <p>Sold by {store.name}</p>
                  {card.checkoutHref && <Link className={styles.textLink} href={card.checkoutHref}>Open test checkout</Link>}
                </article>
              ))}
            </div>}
      </main>
    );
  }
  const themeVars = design ? {
    "--preview-paper": design.appearance.colours.canvas,
    "--preview-ink": design.appearance.colours.ink,
    "--preview-accent": design.appearance.colours.accent,
    "--preview-accent-ink": design.appearance.colours.accentInk,
    "--preview-font": design.design.font === "serif" || (design.design.font === "theme" && design.theme.serif)
      ? 'Georgia, "Times New Roman", serif' : "system-ui, sans-serif",
  } as CSSProperties : undefined;
  const catalogueAvailable = (firstProduct !== undefined && catalogue !== null) || hammyCatalogue !== null;
  const declaredCollections = declaredMerchantCollectionEntries(copy?.tabs);
  const declaredKeys = new Set(declaredCollections.map(item => merchantCategoryKey(item.category)));
  const collections = merchantCollections(catalogueAvailable ? cards : [], declaredCollections);
  const legacyName = collectionSlug && declaredCollections.length
    ? merchantCollections(cards).find(item => item.slug === collectionSlug)?.name : undefined;
  const collection = collections.find(item => item.slug === collectionSlug
    || (legacyName !== undefined && declaredKeys.has(merchantCategoryKey(item.category))
      && merchantCategoryKey(item.category) === merchantCategoryKey(legacyName)));
  const declaredCollection = collection && declaredKeys.has(merchantCategoryKey(collection.category));
  if (catalogueAvailable && collectionSlug && !collection) notFound();

  const visibleCards = collection ? cards.filter(card => declaredCollection
    ? merchantCategoryKey(card.category) === merchantCategoryKey(collection.category)
    : card.category === collection.category) : collectionSlug ? []
      : declaredCollections.length ? cards.filter(card => declaredKeys.has(merchantCategoryKey(card.category))) : cards;
  const namedCollections = isHammy && !declaredCollections.length
    ? collections : collections.filter(item => declaredKeys.has(merchantCategoryKey(item.category)));
  const collectionNavigation = namedCollections.length > 0 && (
    <nav className={isOla && browseCollections ? previewStyles.olaCollectionDirectory : previewStyles.collectionsNav}
      aria-label={browseCollections ? "Collection directory" : "Shop collections"}>
      {isOla && !browseCollections && (
        <Link className={previewStyles.olaAllCollections} href={browseHref}>All collections</Link>
      )}
      {namedCollections.map(item => (
        <Link key={item.slug} aria-current={collection?.slug === item.slug ? "page" : undefined}
          href={collectionHref(item.slug)}>{item.name}</Link>
      ))}
    </nav>
  );

  const sharedTheme = design && (isHammy || isOla || design.theme.id === "adire" || design.theme.id === "accra") && catalogueAvailable;
  const olaHomepage = !collectionSlug && !browseCollections && design?.theme.id === "adire" && isOla;
  const artwork = isOla ? copy?.tabs?.find(tab => isOlaDesignArtworkTab(tab.title))?.body : undefined;
  const isStorePage = (tab: { title: string; id: string; body: string }) =>
    !isMerchantCollectionsTab(tab) && !(isOla && (isOlaDesignArtworkTab(tab.title) || isOlaProductPhotosTab(tab.title)));
  const campaign = olaHomepage ? {
    hero: <OlaCampaignHero />,
    collections: <OlaCampaignCollections collections={namedCollections.map(({ name, category, slug }) => ({ name, category, href: collectionHref(slug) }))} />,
    collectionsHref: browseHref,
    browseHref,
    sections: namedCollections.filter(item => ["Men’s Native Wear", "Women’s Native Wear", "Sewing Fabrics & Kits"].includes(item.category))
      .map(item => ({ name: item.name, href: collectionHref(item.slug) })),
  } : undefined;
  const marketPath = collection && declaredCollection
    ? `${previewPath}/collections/${collection.slug}` : previewPath;
  const marketSelector = <MarketSwitcher market={marketCode} settings={settings} previewPath={marketPath}
    previewSearch={extraSearch + (browseCollections ? "&shop=collections" : "")} compact />;
  const otherMarketCode = marketCode === "GB" ? "NG" : "GB";
  const otherMarketHasProducts = !isHammy && (firstProduct?.market === otherMarketCode || catalogue?.some(item => item.market === otherMarketCode));
  const menu = merchantPreviewMenu(copy ? { ...copy, tabs: copy.tabs?.filter(isStorePage) } : copy, visibleCards.length > 0);
  const sections = [
    ...(copy?.about ? [{ id: merchantMenuDestinations.about.anchor, title: merchantMenuDestinations.about.label, body: copy.about }] : []),
    ...(copy?.contactEmail ? [{ id: merchantMenuDestinations.contact.anchor, title: merchantMenuDestinations.contact.label, email: copy.contactEmail }] : []),
    ...(copy?.deliveryAndReturns ? [{ id: merchantMenuDestinations.delivery.anchor, title: merchantMenuDestinations.delivery.label, body: copy.deliveryAndReturns }] : []),
    ...(copy?.tabs ?? []).filter(isStorePage).map(tab => ({ id: merchantTabAnchor(tab.id), title: tab.title, body: tab.body })),
  ];

  const collectionDesigns = isOla && collection ? <OlaCollectionDesigns collection={collection.category} artwork={artwork} /> : null;
  const storeInformation = <>
    {sections.map(section => (
        <section key={section.id} id={section.id} className={`${shop.section} ${previewStyles.storeSection}`} aria-labelledby={section.id + "-title"}>
          <div className={shop.sectionHeading}><h2 id={section.id + "-title"}>{section.title}</h2></div>
          {"email" in section
            ? <a className={shop.secondary} href={`mailto:${section.email}`}>{section.email}</a>
            : <p className={previewStyles.sectionCopy}>{section.body}</p>}
        </section>
      ))}
  </>;

  return (
    <div id="merchant-preview-top" className={`${shop.shop} ${previewStyles.previewStore}`} data-merchant-buyer-preview data-theme={design?.theme.id} style={themeVars}>
      <aside className={previewStyles.toolbar} aria-label="Storefront preview controls">
        <div className={previewStyles.toolbarRow}>
          <div className={previewStyles.toolbarIdentity}>
            <Link className={previewStyles.previewBrand} href="/platform/app/workspace" aria-label="Zayvi merchant overview">
              <ZayviWordmark alt="Zayvi" className={previewStyles.previewLogo} />
            </Link>
            <div>
              <strong>{trial ? "Theme trial" : isDraft ? "Saved draft" : "Buyer preview"}</strong>
              <span>{market.name} · {market.currency} · Test mode</span>
            </div>
          </div>
          <nav className={previewStyles.toolbarActions} aria-label="Preview actions">
            {trial
              ? <Link className={previewStyles.toolbarPrimary} href={merchantThemeEditorHref(trial.design)} target="_top">Choose this theme</Link>
              : <Link className={previewStyles.toolbarPrimary} href="/platform/app/workspace/content#storefront-design"><PanelsTopLeft size={16} aria-hidden="true" /> Edit storefront</Link>}
            {isDraft || trial
              ? <Link href={`${previewPath}?market=${marketCode}`}>View published Preview</Link>
              : content?.draft && <Link href={`${previewPath}?market=${marketCode}&view=draft`}>View saved draft</Link>}
            <Link href={`${previewPath}?market=${marketCode}&channel=marketplace`}>Marketplace preview <ArrowUpRight size={14} aria-hidden="true" /></Link>
          </nav>
        </div>
        {isHammy && hammyCatalogue === null && <p role="status">Hammy’s existing UK listings are temporarily unavailable.</p>}
        {query.view === "draft" && !isDraft && <p role="status">Using the published content because there is no saved draft.</p>}
      </aside>
      {sharedTheme ? (
        <MerchantThemeShop key={`${design.theme.id}:${marketCode}:${collectionSlug ?? query.shop ?? ""}`}
          theme={{ ...design.theme, ...design.appearance.colours }} storeId={store.id} storeName={isHammy ? "Hammy Store" : store.name}
          headline={copy?.headline ?? (isHammy ? "Hammy Store" : store.name)} intro={copy?.intro} font={design.design.font} composition={design.design.composition}
          market={marketCode} collection={collection?.name} browseCollections={browseCollections} homeHref={homeHref} browseHref={browseHref}
          menu={menu} marketSelector={marketSelector} collections={collectionNavigation} content={storeInformation} collectionContent={collectionDesigns} campaign={campaign}
          products={visibleCards.map(card => card.themeProduct)}
          bagProducts={bagProducts} />
      ) : <PreviewBag key={`${marketCode}:${collectionSlug ?? ""}`}
        storeId={store.id}
        market={marketCode}
        bagItems={bagProducts.map(item => ({ ...item, price: item.formattedPrice }))}
        storeName={isHammy ? "Hammy" : store.name}
        marketLabel={market ? `${market.name} · ${market.currency}` : undefined}
        cards={visibleCards}
        marketSelector={marketSelector}
        menu={menu}
        useDefaultMenu={copy?.menu === undefined}
        shopAllHref={collectionSlug ? `${homeHref}#merchant-preview-collection` : undefined}
        hero={(<>
          {declaredCollections.length > 0 && collectionNavigation}
          <section className={previewStyles.storeHero} aria-labelledby="merchant-preview-title">
            <div>
              {collectionSlug && <Link href={homeHref}>Back to storefront</Link>}
              <h1 id="merchant-preview-title">{collection?.name ?? (collectionSlug ? "Collection" : copy?.headline ?? (isHammy ? "Hammy Store" : store.name))}</h1>
              {!collectionSlug && copy?.intro && <p>{copy.intro}</p>}
              {!collectionSlug && visibleCards.length > 0 && <a className={shop.primary} href="#merchant-preview-collection">Shop the collection</a>}
              {!collectionSlug && !declaredCollections.length && collections.length > 0 && (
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
        </>)}
      >
        {!catalogueAvailable ? (
          <p role="status">Your catalogue is temporarily unavailable. Try again shortly.</p>
        ) : (
          <div className={previewStyles.emptyCollection}>
            <p>{declaredCollection
              ? "Coming soon. We’re sourcing this collection."
              : `No products listed for ${market.name} yet.`}</p>
            <div className={previewStyles.emptyActions}>
              <Link className={shop.secondary} href={`/platform/app/workspace/catalogue?market=${marketCode}&view=add#first-product`}>
                Add a product for {marketCode === "GB" ? "the UK" : "Nigeria"}
              </Link>
              {otherMarketHasProducts && <Link className={shop.secondary} href={`/platform/app/workspace/preview?market=${otherMarketCode}${extraSearch}#merchant-preview-collection`}>
                View {otherMarketCode === "GB" ? "UK" : "Nigeria"} products
              </Link>}
            </div>
          </div>
        )}
      </PreviewBag>}
      {!sharedTheme && <>{collectionDesigns}{storeInformation}</>}

      {!sharedTheme && <footer className={previewStyles.credit}>
        <Link href="/platform">Powered by Zayvi</Link>
      </footer>}
    </div>
  );
}
