import { ALL_STUDIO_THEMES, type StudioTheme } from "./theme-registry";
import { validateAppearance } from "./theme-appearance";
import { defaultStorefrontComposition, parseStorefrontComposition, parseStorefrontDesignOptions, type StorefrontComposition } from "./storefront-composition";

export const merchantStorefrontThemes = ALL_STUDIO_THEMES.filter(theme => !theme.premium && !theme.reviewOnly);

export const flexibleStorefrontTheme: StudioTheme = {
  id: "flexible", name: "Flexible storefront", family: "general-commerce", collection: "Signature", free: true,
  description: "Arrange your own homepage, choose how products are presented, and use your brand colours.",
  industries: [], layout: "catalogue", canvas: "#faf9f5", ink: "#1b2220", accent: "#21483e", accentInk: "#ffffff",
  serif: false, headline: "Welcome to our store",
};

export type MerchantStorefrontDesign = {
  themeId: string;
  palette: "signature" | "paper" | "night" | "custom";
  font: "theme" | "sans" | "serif";
  composition?: StorefrontComposition;
  colours?: { canvas: string; ink: string; accent: string };
};

export const defaultMerchantStorefrontDesign: MerchantStorefrontDesign = {
  themeId: "canvas", palette: "signature", font: "theme",
};

export function resolveMerchantStorefrontDesign(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const { themeId, palette, font, composition, colours } = value as Record<string, unknown>;
  const isFlexible = themeId === flexibleStorefrontTheme.id;
  const theme = isFlexible ? flexibleStorefrontTheme : merchantStorefrontThemes.find(item => item.id === themeId);
  if (!theme || (palette !== "signature" && palette !== "paper" && palette !== "night" && !(isFlexible && palette === "custom")) ||
      (font !== "theme" && font !== "sans" && font !== "serif")) return null;
  const design: MerchantStorefrontDesign = { themeId: theme.id, palette, font };
  if (isFlexible) {
    const layout = composition === undefined ? defaultStorefrontComposition : parseStorefrontComposition(composition);
    if (!layout) return null;
    design.composition = layout;
  }
  try {
    const appearance = validateAppearance({ palette, font, colours }, theme);
    if (palette === "custom") {
      const { canvas, ink, accent } = appearance.colours;
      design.colours = { canvas, ink, accent };
    }
    return { theme, design, appearance };
  } catch {
    return null;
  }
}

const workspaceStorefrontPath = "/platform/app/workspace";

export function merchantDesignOptions(design: MerchantStorefrontDesign) {
  if (design.themeId !== flexibleStorefrontTheme.id) return undefined;
  return JSON.stringify({ composition: design.composition ?? defaultStorefrontComposition, colours: design.colours });
}

export function merchantDesignQuery(design: MerchantStorefrontDesign) {
  const query = new URLSearchParams({ theme: design.themeId, palette: design.palette, font: design.font });
  const options = merchantDesignOptions(design);
  if (options) query.set("options", options);
  return query;
}

export function merchantThemeEditorHref(design: MerchantStorefrontDesign) {
  return `${workspaceStorefrontPath}/content?${merchantDesignQuery(design)}#storefront-design`;
}

export function merchantThemeBuyerTrialHref(design: MerchantStorefrontDesign, market?: "GB" | "NG") {
  const query = new URLSearchParams(market ? { market, view: "draft" } : { view: "draft" });
  for (const [key, value] of merchantDesignQuery(design)) query.set(key, value);
  return `${workspaceStorefrontPath}/preview?${query}`;
}

export function merchantCheckoutPreviewReturn(value: unknown, market: "GB" | "NG") {
  if (typeof value !== "string" || value.length > 1200 || /[\s\\#]/.test(value)) return;
  const match = /^(\/platform\/app\/workspace\/preview(?:\/collections\/[a-z0-9-]{1,160})?)\?([^?]+)$/.exec(value);
  if (!match) return;
  const [, path, search] = match;
  const query = new URLSearchParams(search);
  if (query.get("market") !== market) return;

  const params = new URLSearchParams({ market });
  if (query.get("view") === "draft") params.set("view", "draft");
  const trial = resolveMerchantStorefrontDesign({
    themeId: query.get("theme"), palette: query.get("palette"), font: query.get("font"),
    ...parseStorefrontDesignOptions(query.get("options")),
  });
  if (trial) {
    for (const [key, option] of merchantDesignQuery(trial.design)) params.set(key, option);
  }
  if (path === `${workspaceStorefrontPath}/preview` && query.get("shop") === "collections") params.set("shop", "collections");
  return `${path}?${params}` === value ? value : undefined;
}
