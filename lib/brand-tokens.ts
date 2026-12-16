/**
 * Brand token resolver for the Zayvi storefront.
 * Maps theme palette presets (and optional custom colours) to concrete CSS values.
 * Used so the same layout can take a merchant's colours without structural changes.
 *
 * Does not alter Default Store design. Components opt in by accepting an optional brand prop.
 */

import type { PalettePreset, StorefrontThemeConfig } from "./storefront-theme";

export type ResolvedBrand = {
  primary: string;
  primarySoft: string;
  text: string;
  background: string;
  accent: string;
  displayName: string;
};

const PRESET_COLOURS: Record<PalettePreset, Omit<ResolvedBrand, "displayName">> = {
  "warm-neutral": {
    primary: "#17251e",
    primarySoft: "#f0f5f0",
    text: "#111111",
    background: "#f8f8f6",
    accent: "#16a34a",
  },
  "cool-minimal": {
    primary: "#1e293b",
    primarySoft: "#f1f5f9",
    text: "#0f172a",
    background: "#f8fafc",
    accent: "#0ea5e9",
  },
  ink: {
    primary: "#0a0a0a",
    primarySoft: "#f5f5f5",
    text: "#111111",
    background: "#fafafa",
    accent: "#404040",
  },
  forest: {
    primary: "#14532d",
    primarySoft: "#ecfdf5",
    text: "#052e16",
    background: "#f0fdf4",
    accent: "#16a34a",
  },
  "merchant-custom": {
    primary: "#17251e",
    primarySoft: "#f0f5f0",
    text: "#111111",
    background: "#f8f8f6",
    accent: "#16a34a",
  },
};

export function resolveBrand(config?: Partial<StorefrontThemeConfig> | null): ResolvedBrand {
  const palette = config?.brand?.palette ?? "warm-neutral";
  const base = PRESET_COLOURS[palette] ?? PRESET_COLOURS["warm-neutral"];
  const custom = config?.brand?.customColours;

  return {
    primary: custom?.primary ?? base.primary,
    primarySoft: base.primarySoft,
    text: custom?.text ?? base.text,
    background: custom?.background ?? base.background,
    accent: custom?.accent ?? base.accent,
    displayName: config?.brand?.displayName?.trim() || "Zayvi",
  };
}
