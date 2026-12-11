import { notFound, redirect } from "next/navigation";
import ThemeDemo from "@/components/themes/ThemeDemo";
import { ALL_STUDIO_THEMES } from "@/lib/theme-registry";
import { getMerchantPreviewSession } from "../../../merchant-session";

export default async function MerchantThemeDemo({ params }: { params: Promise<{ themeId: string }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const { themeId } = await params;
  const theme = ALL_STUDIO_THEMES.find(item => item.id === themeId);
  if (!theme) notFound();
  const path = "/platform/app/workspace/themes";

  return <ThemeDemo theme={theme} query="" previewPath={`${path}/${theme.id}/canvas`}
    backHref={path} backLabel="All theme demos" studioHref={`${path}/${theme.id}/catalogue`} studioLabel="Try with my catalogue"
    title={theme.premium ? `${theme.name} · Premium preview` : theme.name} />;
}
