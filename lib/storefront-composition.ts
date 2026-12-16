export const homeSections = {
  hero: "Welcome",
  collections: "Collections",
  products: "Products",
  information: "Store information",
} as const;

export type HomeSection = keyof typeof homeSections;
export const heroLayouts = { split: "Split image and text", editorial: "Full-width image", compact: "Small featured image", text: "Text only" } as const;
export const productLayouts = { two: "Two columns", three: "Three columns", four: "Four columns", list: "Product list" } as const;
export const photoRatios = { square: "Square", portrait: "Portrait", landscape: "Landscape" } as const;
export const pageWidths = { wide: "Wide", contained: "Contained" } as const;
export const heroTones = { neutral: "Page colours", accent: "Accent background" } as const;

export type StorefrontComposition = {
  sections: HomeSection[];
  hero: keyof typeof heroLayouts;
  products: keyof typeof productLayouts;
  photos: keyof typeof photoRatios;
  width: keyof typeof pageWidths;
  tone: keyof typeof heroTones;
  featuredProductId?: string;
};

export const defaultStorefrontComposition: StorefrontComposition = {
  sections: ["hero", "collections", "products", "information"],
  hero: "split", products: "three", photos: "portrait", width: "wide", tone: "neutral",
};

function hasOption<T extends object>(options: T, value: unknown): value is keyof T {
  return typeof value === "string" && Object.hasOwn(options, value);
}

export function parseStorefrontComposition(raw: unknown): StorefrontComposition | null {
  if (!raw || typeof raw !== "object") return null;
  const { sections, hero, products, photos, width, tone, featuredProductId } = raw as Record<string, unknown>;
  if (!Array.isArray(sections) || sections.length > 4 || !sections.every(section => hasOption(homeSections, section)) ||
      new Set(sections).size !== sections.length || !sections.includes("products") || !sections.includes("information") ||
      !hasOption(heroLayouts, hero) || !hasOption(productLayouts, products) || !hasOption(photoRatios, photos) ||
      !hasOption(pageWidths, width) || !hasOption(heroTones, tone) ||
      (featuredProductId !== undefined && (typeof featuredProductId !== "string" ||
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(featuredProductId)))) return null;
  return { sections, hero, products, photos, width, tone, ...(featuredProductId ? { featuredProductId } : {}) };
}

export function parseStorefrontDesignOptions(value: unknown): { composition?: unknown; colours?: unknown } {
  if (typeof value !== "string" || value.length > 1000) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === "object") {
      const { composition, colours } = parsed as Record<string, unknown>;
      return { composition, colours };
    }
  } catch {
    // Invalid URL or form values cannot introduce layout or colour settings.
  }
  return {};
}

const productFirst: HomeSection[] = ["products", "hero", "collections", "information"];
const collectionFirst: HomeSection[] = ["collections", "hero", "products", "information"];
const storyFirst: HomeSection[] = ["hero", "information", "products", "collections"];
const shoppingFirst: HomeSection[] = ["hero", "products", "collections", "information"];

function preset(hero: StorefrontComposition["hero"], products: StorefrontComposition["products"],
  photos: StorefrontComposition["photos"], settings: Partial<Pick<StorefrontComposition, "sections" | "width" | "tone">> = {}): StorefrontComposition {
  return { ...defaultStorefrontComposition, hero, products, photos, ...settings };
}

/** Private theme trials and merchant buyer pages share each preset's product presentation. */
export const themeCompositions: Readonly<Record<string, StorefrontComposition>> = {
  "everyday-edit": preset("compact", "three", "portrait", { width: "contained", sections: shoppingFirst }),
  "clean-commerce": preset("text", "four", "square", { sections: productFirst }),
  atelier: preset("split", "two", "portrait", { width: "contained", sections: storyFirst }),
  horizon: preset("split", "three", "landscape", { sections: collectionFirst, tone: "accent" }),
  circuit: preset("compact", "list", "square", { sections: shoppingFirst }),
  pantry: preset("text", "four", "square", { sections: collectionFirst, tone: "accent" }),
  habitat: preset("editorial", "two", "landscape", { width: "contained", sections: storyFirst }),
  trade: preset("text", "list", "landscape", { sections: productFirst, width: "contained" }),
  pulse: preset("editorial", "three", "square", { tone: "accent", sections: shoppingFirst }),
  orbit: preset("compact", "two", "square", { tone: "accent" }),
  studio: preset("text", "two", "portrait", { width: "contained", sections: shoppingFirst }),
  bazaar: preset("split", "four", "square", { tone: "accent", sections: collectionFirst }),
  monolith: preset("editorial", "two", "portrait", { tone: "accent", sections: shoppingFirst }),
  playroom: preset("compact", "three", "square", { tone: "accent", sections: collectionFirst }),
  cinema: preset("editorial", "three", "landscape", { tone: "accent", sections: shoppingFirst }),
  maison: preset("editorial", "two", "landscape", { sections: collectionFirst }),
  prism: preset("compact", "two", "square", { sections: shoppingFirst, width: "contained" }),
  muse: preset("split", "two", "portrait", { sections: shoppingFirst, tone: "accent" }),
  terra: preset("split", "three", "landscape", { width: "contained", sections: storyFirst }),
  district: preset("compact", "four", "landscape", { sections: collectionFirst }),
  adire: preset("editorial", "three", "portrait", { width: "contained" }),
  accra: preset("split", "four", "landscape", { tone: "accent", sections: shoppingFirst }),
  "fashion-showroom": preset("editorial", "list", "portrait", { sections: shoppingFirst }),
  "african-editorial": preset("split", "two", "landscape", { sections: storyFirst, tone: "accent" }),
  "modern-marketplace": preset("compact", "four", "square", { sections: collectionFirst }),
  "atelier-minimal": preset("text", "three", "portrait", { width: "contained", sections: storyFirst }),
  "fresh-market": preset("split", "four", "portrait", { sections: collectionFirst }),
  "spec-sheet": preset("compact", "list", "landscape", { sections: productFirst }),
  mayfair: preset("editorial", "four", "portrait", { sections: collectionFirst, tone: "accent" }),
  camden: preset("editorial", "four", "square", { tone: "accent", sections: shoppingFirst }),
  soho: preset("split", "two", "square", { sections: shoppingFirst, width: "contained" }),
  canvas: preset("compact", "four", "square", { sections: productFirst }),
  original: preset("split", "three", "square", { sections: shoppingFirst }),
};
