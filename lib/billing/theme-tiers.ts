/**
 * Maps the existing theme registry onto billing tiers.
 *
 * - `premium: true` in lib/theme-designs.ts / lib/theme-registry.ts → premium
 * - `reviewOnly: true` (design directions)                          → review-only
 *   (platform-admin review previews; sellers cannot save, publish or render them)
 * - everything else (including `free: true`)                         → standard
 *
 * The tier comes from server-owned registry data, never from a browser flag.
 */

import { ALL_STUDIO_THEMES, type StudioTheme } from "../theme-registry";

export type ThemeTier = "standard" | "premium" | "review-only";
export type ThemeTierResolver = (themeId: string) => ThemeTier | undefined;

export function themeTierOf(theme: Pick<StudioTheme, "premium" | "reviewOnly">): ThemeTier {
  if (theme.premium) return "premium";
  if (theme.reviewOnly) return "review-only";
  return "standard";
}

export function createThemeTierResolver(
  themes: readonly Pick<StudioTheme, "id" | "premium" | "reviewOnly">[] = ALL_STUDIO_THEMES,
): ThemeTierResolver {
  const tiers = new Map<string, ThemeTier>();
  for (const theme of themes) tiers.set(theme.id, themeTierOf(theme));
  return (themeId: string) => (typeof themeId === "string" ? tiers.get(themeId) : undefined);
}
