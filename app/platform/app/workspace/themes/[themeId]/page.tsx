import { notFound, redirect } from "next/navigation";
import ThemeDemo from "@/components/themes/ThemeDemo";
import { flexibleStorefrontTheme } from "@/lib/merchant-storefront-design";
import { isOlaCollectionStore } from "@/lib/ola-collection-designs";
import { ALL_STUDIO_THEMES } from "@/lib/theme-registry";
import { getMerchantPreviewSession } from "../../../merchant-session";

export default async function MerchantThemeDemo({ params, searchParams }: {
  params: Promise<{ themeId: string }>;
  searchParams: Promise<{ source?: string; palette?: string; font?: string; options?: string }>;
}) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const [{ themeId }, { source, palette, font, options }] = await Promise.all([params, searchParams]);
  const flexible = themeId === flexibleStorefrontTheme.id;
  const store = flexible ? await session.runtime.readStore(session.token).catch(() => null) : null;
  if (flexible && (!store || !isOlaCollectionStore(store))) notFound();
  const theme = flexible ? flexibleStorefrontTheme : ALL_STUDIO_THEMES.find(item => item.id === themeId);
  if (!theme) notFound();
  const path = "/platform/app/workspace/themes";

  const inCatalogue = flexible || source === "catalogue";
  const demo = `${path}/${theme.id}`;
  const query = new URLSearchParams();
  if (inCatalogue) {
    if (typeof palette === "string") query.set("palette", palette);
    if (typeof font === "string") query.set("font", font);
    if (flexible && typeof options === "string" && options.length <= 1000) query.set("options", options);
  }

  return <ThemeDemo theme={theme} initialDevice="phone" query={query.toString()}
    previewPath={`${demo}/${inCatalogue ? "catalogue" : "canvas"}`}
    backHref={path} studioHref={flexible ? null : inCatalogue ? demo : `${demo}?source=catalogue`}
    studioLabel={inCatalogue ? "View showcase demo" : "Try with my catalogue"}
    title={theme.name} modeLabel={inCatalogue ? "Catalogue trial" : "Showcase demo"} />;
}
