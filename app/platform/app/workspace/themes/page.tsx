import { redirect } from "next/navigation";
import ThemeGallery from "@/components/themes/ThemeGallery";
import { isOlaCollectionStore } from "@/lib/ola-collection-designs";
import { getMerchantPreviewSession } from "../../merchant-session";

export default async function MerchantThemes() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const store = await session.runtime.readStore(session.token).catch(() => null);
  return <ThemeGallery merchant showFlexibleStorefront={Boolean(store && isOlaCollectionStore(store))} />;
}
