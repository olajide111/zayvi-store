import Link from "next/link";
import { redirect } from "next/navigation";
import { getMerchantPreviewSession } from "../../merchant-session";
import { flexibleStorefrontTheme, resolveMerchantStorefrontDesign } from "@/lib/merchant-storefront-design";
import { isOlaCollectionStore } from "@/lib/ola-collection-designs";
import { parseStorefrontDesignOptions } from "@/lib/storefront-composition";
import { isOnMerchantSalesChannel } from "@/lib/merchant-first-product";
import ContentEditor from "./ContentEditor";
import styles from "../../../platform.module.css";
import editor from "./content-editor.module.css";

const editorSections = [
  ["storefront-design", "Theme"],
  ["storefront-homepage", "Homepage"],
  ["storefront-information", "Store information"],
  ["storefront-navigation", "Menu links"],
  ["storefront-custom-tabs", "Custom tabs"],
  ["storefront-actions", "Save and publish"],
] as const;

export default async function Page({ searchParams }: { searchParams: Promise<{ theme?: string; palette?: string; font?: string; options?: string }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const { theme, palette, font, options } = await searchParams;
  const [content, store] = await Promise.all([
    session.runtime.content.read(session.token).catch(() => null),
    session.runtime.readStore(session.token).catch(() => null),
  ]);
  const savedDesign = content?.draft?.design ?? content?.published?.design;
  const ola = Boolean(store && isOlaCollectionStore(store));
  const selectedDesign = (!ola && theme === flexibleStorefrontTheme.id ? null : resolveMerchantStorefrontDesign({
    themeId: theme, palette: palette ?? (theme === savedDesign?.themeId ? savedDesign?.palette : undefined) ?? "signature",
    font: font ?? savedDesign?.font ?? "theme", ...parseStorefrontDesignOptions(options),
  }))?.design;
  const products = ola ? await session.runtime.firstProduct.list(session.token).catch(() => null) : null;
  const layoutProducts = products?.filter(item => isOnMerchantSalesChannel(item.salesChannel, "storefront"))
    .map(({ id, name, market }) => ({ id, name, market }));
  return (
    <div className={styles.innerPage}>
      <Link className={styles.textLink} href="/platform/app/workspace">Back to store setup</Link>
      <h1>Design your storefront<span>.</span></h1>
      <p className={styles.lead}>Choose a theme, edit your store content, then publish to your private buyer preview.</p>
      {content && <nav className={editor.sectionNavigation} aria-label="Storefront editor sections">
        {editorSections.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
      </nav>}
      {content ? <ContentEditor content={content} key={JSON.stringify(selectedDesign)} selectedDesign={selectedDesign} olaArtwork={ola} layoutProducts={layoutProducts} /> : <p role="status">The content editor is unavailable in this deployment.</p>}
      <Link className={styles.textLink} href="/platform/app/workspace/preview">Open private storefront Preview</Link>
    </div>
  );
}
