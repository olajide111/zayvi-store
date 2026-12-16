import { ALL_STUDIO_THEMES } from "./theme-registry";
import { validateAppearance } from "./theme-appearance";

export const merchantStorefrontThemes = ALL_STUDIO_THEMES.filter(theme => !theme.premium && !theme.reviewOnly);

export type MerchantStorefrontDesign = {
  themeId: string;
  palette: "signature" | "paper" | "night";
  font: "theme" | "sans" | "serif";
};

export const defaultMerchantStorefrontDesign: MerchantStorefrontDesign = {
  themeId: "canvas", palette: "signature", font: "theme",
};

export function resolveMerchantStorefrontDesign(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const { themeId, palette, font } = value as Record<string, unknown>;
  const theme = merchantStorefrontThemes.find(item => item.id === themeId);
  if (!theme || (palette !== "signature" && palette !== "paper" && palette !== "night") ||
      (font !== "theme" && font !== "sans" && font !== "serif")) return null;
  const design: MerchantStorefrontDesign = { themeId: theme.id, palette, font };
  try {
    return { theme, design, appearance: validateAppearance({ palette, font }, theme) };
  } catch {
    return null;
  }
}

const workspaceStorefrontPath = "/platform/app/workspace";

export function merchantThemeEditorHref(design: MerchantStorefrontDesign) {
  const query = new URLSearchParams({ theme: design.themeId, palette: design.palette, font: design.font });
  return `${workspaceStorefrontPath}/content?${query}#storefront-design`;
}

export function merchantThemeBuyerTrialHref(design: MerchantStorefrontDesign, market: "GB" | "NG") {
  const query = new URLSearchParams({
    market, view: "draft", theme: design.themeId, palette: design.palette, font: design.font,
  });
  return `${workspaceStorefrontPath}/preview?${query}`;
}
