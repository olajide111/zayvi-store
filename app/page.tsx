import {hasNoReleasedTheme,previewThemeStorefrontEnabled,resolveReleasedTheme} from '@/lib/released-theme';
import Storefront from "@/components/Storefront";
import { callZayviAwsApi } from "@/lib/aws-api";
import { parseSocialLinks, type SocialLinks } from "@/lib/social-links";
import { resolveStorefrontMarket } from "@/lib/storefront-market-server";
import { redirect } from "next/navigation";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const [{ market, settings, unavailable }, socialLinks] = await Promise.all([
    resolveStorefrontMarket(params.market),
    loadSocialLinks(),
  ]);
  if (unavailable) {
    const query = new URLSearchParams({ market });
    for (const [name, value] of Object.entries(params)) {
      if (name === "market" || value === undefined) continue;
      for (const entry of Array.isArray(value) ? value : [value]) query.append(name, entry);
    }
    redirect(`/?${query}`);
  }
  if(previewThemeStorefrontEnabled(process.env)){
    const response=await callZayviAwsApi('/theme-release');
    const release=response.ok?resolveReleasedTheme(response.data):null;
    if (release) {
      return <Storefront key={market} marketCode={market} marketSettings={settings} socialLinks={socialLinks} releasedDesign={release} />;
    }
    if (!response.ok || !hasNoReleasedTheme(response.data)) {
      return <main className="mx-auto max-w-2xl p-8"><h1>Store preview is not ready</h1><p>The released design is unavailable. Please try again later.</p></main>;
    }
  }
  return <Storefront key={market} marketCode={market} marketSettings={settings} socialLinks={socialLinks} defaultDesign={process.env.VERCEL_ENV === "preview"} />;
}

async function loadSocialLinks(): Promise<SocialLinks> {
  const result = await callZayviAwsApi("/storefront-social-links");
  if (!result.ok) return {};

  try {
    return parseSocialLinks((result.data as { links?: unknown } | null)?.links);
  } catch {
    return {};
  }
}
