import { redirect } from "next/navigation";
import ThemeGallery from "@/components/themes/ThemeGallery";
import { getMerchantPreviewSession } from "../../merchant-session";

export default async function MerchantThemes() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  return <ThemeGallery merchant />;
}
