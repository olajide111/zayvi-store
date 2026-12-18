import { redirect } from "next/navigation";
import ThemeGallery from "@/components/themes/ThemeGallery";
import { resolveMerchantStorefrontDesign } from "@/lib/merchant-storefront-design";
import { isOlaCollectionStore } from "@/lib/ola-collection-designs";
import { getMerchantPreviewSession } from "../../merchant-session";

export default async function MerchantThemes() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const [store, content] = await Promise.all([
    session.runtime.readStore(session.token).catch(() => null),
    session.runtime.content.read(session.token).catch(() => null),
  ]);
  const publishedTheme = resolveMerchantStorefrontDesign(content?.published?.design)?.theme;
  const draftTheme = resolveMerchantStorefrontDesign(content?.draft?.design)?.theme;
  return <ThemeGallery merchant showFlexibleStorefront={Boolean(store && isOlaCollectionStore(store))}
    publishedTheme={publishedTheme ? { id: publishedTheme.id, name: publishedTheme.name } : undefined}
    draftTheme={draftTheme ? { id: draftTheme.id, name: draftTheme.name } : undefined} />;
}
