import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import ThemedShop from "@/components/themes/ThemedShop";
import { flexibleStorefrontTheme, merchantThemeBuyerTrialHref, merchantThemeEditorHref, resolveMerchantStorefrontDesign } from "@/lib/merchant-storefront-design";
import { ALL_STUDIO_THEMES } from "@/lib/theme-registry";
import { isOnMerchantSalesChannel } from "@/lib/merchant-first-product";
import { isOlaCollectionStore, isOlaProductPhotosTab, olaArtworkOverrides, olaProductPhoto } from "@/lib/ola-collection-designs";
import { isHammyMerchantStore } from "@/lib/hammy-merchant-catalogue";
import { hammyPreviewProducts } from "../../../preview/hammy-preview-products";
import { parseStorefrontDesignOptions } from "@/lib/storefront-composition";
import { usesSharedCatalogue } from "@/lib/theme-preview-engine";
import type { StudioProduct } from "@/lib/theme-studio";
import { getMerchantPreviewSession } from "../../../../merchant-session";
import styles from "../../../../../platform.module.css";

const themePath = "/platform/app/workspace/themes";
export const metadata: Metadata = { title: "Private merchant theme preview | Zayvi", robots: { index: false, follow: false } };

export default async function MerchantThemeCatalogue({ params, searchParams }: {
  params: Promise<{ themeId: string }>;
  searchParams: Promise<{ market?: string; palette?: string; font?: string; options?: string }>;
}) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const [{ themeId }, { market, palette, font, options }] = await Promise.all([params, searchParams]);
  const flexible = themeId === flexibleStorefrontTheme.id;
  const theme = flexible ? flexibleStorefrontTheme : ALL_STUDIO_THEMES.find(item => item.id === themeId);
  if (!theme) notFound();

  const [store, listings, content] = await Promise.all([
    session.runtime.readStore(session.token).catch(() => null),
    session.runtime.firstProduct.list(session.token).catch(() => null),
    session.runtime.content.read(session.token).catch(() => null),
  ]);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");

  const isHammy = isHammyMerchantStore(store);
  const marketCode = isHammy ? "GB" : market === "NG" || market === "GB" ? market : listings?.find(item => item.isFirst)?.market ?? "GB";
  const isOla = isOlaCollectionStore(store);
  if (flexible && !isOla) notFound();
  const selection = resolveMerchantStorefrontDesign({
    themeId,
    palette: palette ?? "signature",
    font: font ?? "theme",
    ...(flexible ? parseStorefrontDesignOptions(options) : {}),
  });
  // Run selectable themes through the same storefront and bag as the saved buyer design.
  if ((isHammy || isOla) && selection) redirect(merchantThemeBuyerTrialHref(selection.design, marketCode));
  const hammyCatalogue = isHammy ? await session.runtime.firstProduct.readHammy(session.token).catch(() => null) : null;
  const copy = content?.draft ?? content?.published;
  const photos = isOla ? olaArtworkOverrides(copy?.tabs?.find(tab => isOlaProductPhotosTab(tab.title))?.body) : null;
  const products: StudioProduct[] = [...hammyPreviewProducts(hammyCatalogue?.listings ?? []), ...(listings ?? []).filter(item =>
    item.market === marketCode && isOnMerchantSalesChannel(item.salesChannel, "storefront")
  ).map(item => ({
    id: item.id,
    name: item.name,
    price: Number(item.price),
    currency: marketCode === "NG" ? "NGN" : "GBP",
    category: item.category || item.industry,
    description: item.description ?? "",
    image: olaProductPhoto(photos, item.id),
    videoUrl: item.videoUrl,
    brand: item.brand,
  }))];
  function catalogueHref(country: "GB" | "NG") {
    const query = new URLSearchParams({ market: country });
    if (selection) {
      query.set("palette", selection.design.palette);
      query.set("font", selection.design.font);
    }
    return `${base}/catalogue?${query}`;
  }
  const base = `${themePath}/${theme.id}`;

  return (
    <main>
      <div className={styles.innerPage}>
        <div className={styles.actions}>
          <Link className={styles.textLink} href={themePath} target="_top">All themes</Link>
          <Link className={styles.textLink} href={base} target="_top">Showcase demo</Link>
          {selection && <Link className={styles.textLink} target="_top" href={merchantThemeEditorHref(selection.design)}>Choose this theme</Link>}
        </div>
        <h1>{theme.name} with {store.name}’s catalogue</h1>
        <p>Compare the look with your own items in private Preview. The layout trial does not take payments or change your saved design.</p>
        {!selection && <p>This design is available for preview only.</p>}
        {usesSharedCatalogue(theme) && <p>The catalogue trial uses the shared shopping layout. Open the showcase demo to see this theme’s campaign layout.</p>}
        <nav className={styles.actions} aria-label="Preview country">
          <Link className={styles.textLink} aria-current={marketCode === "GB" ? "page" : undefined} href={catalogueHref("GB")}>UK catalogue</Link>
          {!isHammy && <Link className={styles.textLink} aria-current={marketCode === "NG" ? "page" : undefined} href={catalogueHref("NG")}>Nigeria catalogue</Link>}
        </nav>
      </div>
      {listings === null && hammyCatalogue === null ? <p className={styles.innerPage} role="alert">Your catalogue is unavailable. Reopen this preview to try again.</p> : (
        <ThemedShop key={`${theme.id}:${marketCode}`} mainLandmark={false} theme={selection ? { ...theme, ...selection.appearance.colours } : theme} source="merchant" sampleProducts={products}
          brand={isHammy ? "Hammy Store" : store.name} headline={copy?.headline ?? ""} font={selection?.design.font ?? "theme"} motion="off" view="home" palette="theme"
          market={marketCode} merchantAbout={copy?.about ? { title: "About us", body: copy.about } : undefined} />
      )}
    </main>
  );
}
