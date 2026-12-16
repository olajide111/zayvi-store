import { notFound, redirect } from "next/navigation";
import ThemeDemo from "@/components/themes/ThemeDemo";
import { ALL_STUDIO_THEMES } from "@/lib/theme-registry";
import { getMerchantPreviewSession } from "../../../merchant-session";

export default async function MerchantThemeDemo({ params, searchParams }: {
  params: Promise<{ themeId: string }>;
  searchParams: Promise<{ source?: string; palette?: string; font?: string }>;
}) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const [{ themeId }, { source, palette, font }] = await Promise.all([params, searchParams]);
  const theme = ALL_STUDIO_THEMES.find(item => item.id === themeId);
  if (!theme) notFound();
  const path = "/platform/app/workspace/themes";

  const inCatalogue = source === "catalogue";
  const demo = `${path}/${theme.id}`;
  const query = new URLSearchParams();
  if (inCatalogue) {
    if (typeof palette === "string") query.set("palette", palette);
    if (typeof font === "string") query.set("font", font);
  }

  return <ThemeDemo theme={theme} initialDevice="phone" query={query.toString()}
    previewPath={`${demo}/${inCatalogue ? "catalogue" : "canvas"}`}
    backHref={path} studioHref={inCatalogue ? demo : `${demo}?source=catalogue`}
    studioLabel={inCatalogue ? "View showcase demo" : "Try with my catalogue"}
    title={theme.name} modeLabel={inCatalogue ? "Catalogue trial" : "Showcase demo"} />;
}
