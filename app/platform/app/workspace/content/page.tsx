import Link from "next/link";
import { redirect } from "next/navigation";
import { getMerchantPreviewSession } from "../../merchant-session";
import { merchantStorefrontThemes } from "@/lib/merchant-storefront-design";
import { isOlaCollectionStore } from "@/lib/ola-collection-designs";
import ContentEditor from "./ContentEditor";
import styles from "../../../platform.module.css";

export default async function Page({ searchParams }: { searchParams: Promise<{ theme?: string }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const { theme } = await searchParams;
  const selectedThemeId = merchantStorefrontThemes.find(item => item.id === theme)?.id;
  const [content, store] = await Promise.all([
    session.runtime.content.read(session.token).catch(() => null),
    session.runtime.readStore(session.token).catch(() => null),
  ]);
  return (
    <div className={styles.innerPage}>
      <Link className={styles.textLink} href="/platform/app/workspace">Back to store setup</Link>
      <h1>Design your storefront<span>.</span></h1>
      <p className={styles.lead}>Choose a theme, then edit your homepage, store menu and policies. Publishing updates the private buyer preview for both countries.</p>
      {content ? <ContentEditor content={content} selectedThemeId={selectedThemeId} olaArtwork={Boolean(store && isOlaCollectionStore(store))} /> : <p role="status">The content editor is unavailable in this deployment.</p>}
      <Link className={styles.textLink} href="/platform/app/workspace/preview">Open private storefront Preview</Link>
    </div>
  );
}
