import Link from "next/link";
import { redirect } from "next/navigation";
import { getMerchantPreviewSession } from "../../merchant-session";
import { resolveMerchantStorefrontDesign } from "@/lib/merchant-storefront-design";
import { isOlaCollectionStore } from "@/lib/ola-collection-designs";
import ContentEditor from "./ContentEditor";
import styles from "../../../platform.module.css";

export default async function Page({ searchParams }: { searchParams: Promise<{ theme?: string; palette?: string; font?: string }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const { theme, palette, font } = await searchParams;
  const [content, store] = await Promise.all([
    session.runtime.content.read(session.token).catch(() => null),
    session.runtime.readStore(session.token).catch(() => null),
  ]);
  const savedDesign = content?.draft?.design ?? content?.published?.design;
  const selectedDesign = resolveMerchantStorefrontDesign({
    themeId: theme, palette: palette ?? savedDesign?.palette ?? "signature", font: font ?? savedDesign?.font ?? "theme",
  })?.design;
  return (
    <div className={styles.innerPage}>
      <Link className={styles.textLink} href="/platform/app/workspace">Back to store setup</Link>
      <h1>Design your storefront<span>.</span></h1>
      <p className={styles.lead}>Choose a theme, edit your store content, then publish to the private buyer preview for both countries.</p>
      {content ? <ContentEditor content={content} key={JSON.stringify(selectedDesign)} selectedDesign={selectedDesign} olaArtwork={Boolean(store && isOlaCollectionStore(store))} /> : <p role="status">The content editor is unavailable in this deployment.</p>}
      <Link className={styles.textLink} href="/platform/app/workspace/preview">Open private storefront Preview</Link>
    </div>
  );
}
