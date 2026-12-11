import { ALL_STUDIO_THEMES } from "./theme-registry";
import { validateAppearance } from "./theme-appearance";

const themeIds = ["canvas", "mayfair", "camden", "soho"] as const;

export const merchantStorefrontThemes = themeIds.flatMap(id => {
  const theme = ALL_STUDIO_THEMES.find(item => item.id === id);
  return theme ? [theme] : [];
});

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
