import { resolveMerchantStorefrontDesign, type MerchantStorefrontDesign } from "./merchant-storefront-design";

export const merchantMenuDestinations = {
  collection: { label: "All products", anchor: "merchant-preview-collection" },
  about: { label: "About Us", anchor: "merchant-preview-about" },
  contact: { label: "Contact Us", anchor: "merchant-preview-contact" },
  delivery: { label: "Delivery and returns", anchor: "merchant-preview-policies" },
} as const;
export type MerchantMenuDestination = keyof typeof merchantMenuDestinations;
export const defaultMerchantMenu: readonly MerchantMenuDestination[] = ["about", "contact", "delivery"];

export function merchantPreviewMenu(copy: MerchantPreviewCopy | null | undefined, hasProducts: boolean) {
  const available = {
    collection: hasProducts,
    about: Boolean(copy?.about),
    contact: Boolean(copy?.contactEmail),
    delivery: Boolean(copy?.deliveryAndReturns),
  };
  return [
    ...(copy?.menu ?? defaultMerchantMenu).filter(destination => available[destination])
      .map(destination => merchantMenuDestinations[destination]),
    ...(copy?.tabs ?? []).map(tab => ({ label: tab.title, anchor: merchantTabAnchor(tab.id) })),
  ];
}

function isMenuDestination(value: unknown): value is MerchantMenuDestination {
  return typeof value === "string" && Object.hasOwn(merchantMenuDestinations, value);
}

export type MerchantPreviewCopy = {
  headline: string;
  intro: string;
  about?: string;
  contactEmail?: string;
  deliveryAndReturns?: string;
  menu?: MerchantMenuDestination[];
  tabs?: MerchantStorefrontTab[];
  design?: MerchantStorefrontDesign;
};

export const merchantContentLimit = 900;
export const merchantTabLimit = 4;
export const merchantTabTitleLimit = 48;
export const merchantTabBodyLimit = 500;
export type MerchantStorefrontTab = { id: string; title: string; body: string };

export const merchantCollectionsTabTitle = "Collections";
export const merchantCollectionLimit = 16;
export const merchantCollectionNameLimit = 64;
export type MerchantCollectionEntry = { name: string; category: string };

export function isMerchantCollectionsTab(tab: MerchantStorefrontTab) {
  return tab.title.trim().toLowerCase() === merchantCollectionsTabTitle.toLowerCase();
}

export function merchantCategoryKey(value: string) {
  return value.normalize("NFKD").toLowerCase()
    .replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function declaredMerchantCollectionEntries(tabs: readonly MerchantStorefrontTab[] = []) {
  const collectionTab = tabs.find(isMerchantCollectionsTab);
  const entries: MerchantCollectionEntry[] = [];
  const names = new Set<string>();
  const categories = new Set<string>();
  for (const line of collectionTab?.body.split(/\r?\n/) ?? []) {
    const parts = line.split("\t").map(part => part.trim());
    const [name, category = name] = parts;
    if (parts.length > 2 || parts.some(part => part.length > merchantCollectionNameLimit || /\p{Cc}/u.test(part))) continue;
    const nameKey = merchantCategoryKey(name), categoryKey = merchantCategoryKey(category);
    if (!nameKey || !categoryKey || names.has(nameKey) || categories.has(categoryKey)) continue;
    names.add(nameKey);
    categories.add(categoryKey);
    entries.push({ name, category });
    if (entries.length === merchantCollectionLimit) break;
  }
  return entries;
}

export function declaredMerchantCollections(tabs: readonly MerchantStorefrontTab[] = []) {
  return declaredMerchantCollectionEntries(tabs).map(entry => entry.name);
}

export function merchantCollectionBody(entries: readonly MerchantCollectionEntry[]) {
  // A renamed collection keeps its original catalogue category and URL after the tab separator.
  return entries.map(({ name, category }) => name === category ? name : `${name}\t${category}`).join("\n");
}

export function merchantTabAnchor(id: string) {
  return `merchant-preview-tab-${id}`;
}
export type MerchantPreviewContent = {
  draft: MerchantPreviewCopy | null;
  published: MerchantPreviewCopy | null;
  revision: string | null;
};

export function parseMerchantPreviewCopy(value: unknown): MerchantPreviewCopy | null {
  if (!value || typeof value !== "object") return null;
  const { headline, intro, about, contactEmail, deliveryAndReturns, menu, tabs, design } = value as Record<string, unknown>;
  if (typeof headline !== "string" || !headline.trim() || headline.length > 100 || /[\r\n\0]/.test(headline) ||
      typeof intro !== "string" || intro.length > 600 || intro.includes("\0") || !intro.trim()) return null;
  if (typeof about !== "undefined" && !validSection(about) ||
      typeof deliveryAndReturns !== "undefined" && !validSection(deliveryAndReturns) ||
      typeof contactEmail !== "undefined" && (typeof contactEmail !== "string" || contactEmail.length > 160 ||
        (contactEmail.trim() && !/^[a-z0-9._+\-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(contactEmail.trim())))) return null;
  const copy: MerchantPreviewCopy = { headline: headline.trim(), intro: intro.trim() };
  if (typeof about === "string" && about.trim()) copy.about = about.trim();
  if (typeof contactEmail === "string" && contactEmail.trim()) copy.contactEmail = contactEmail.trim();
  if (typeof deliveryAndReturns === "string" && deliveryAndReturns.trim()) copy.deliveryAndReturns = deliveryAndReturns.trim();
  if (menu !== undefined) {
    if (!Array.isArray(menu) || menu.length > 4 || !menu.every(isMenuDestination) ||
        new Set(menu).size !== menu.length) return null;
    copy.menu = menu;
  }
  if (tabs !== undefined) {
    const parsed = parseMerchantTabs(tabs);
    if (!parsed) return null;
    if (parsed.length) copy.tabs = parsed;
  }
  if (design !== undefined) {
    const selection = resolveMerchantStorefrontDesign(design);
    if (!selection) return null;
    copy.design = selection.design;
  }
  // The content is carried inside a size-limited signed operation.
  return new TextEncoder().encode(JSON.stringify(copy)).length <= 4500 ? copy : null;
}

function validSection(value: unknown) {
  return typeof value === "string" && value.length <= merchantContentLimit && !value.includes("\0");
}

function parseMerchantTabs(value: unknown): MerchantStorefrontTab[] | null {
  if (!Array.isArray(value) || value.length > merchantTabLimit) return null;
  const ids = new Set<string>();
  const titles = new Set(Object.values(merchantMenuDestinations).map(item => item.label.toLowerCase()));
  const tabs: MerchantStorefrontTab[] = [];

  for (const candidate of value) {
    if (!candidate || typeof candidate !== "object") return null;
    const { id, title, body } = candidate as Record<string, unknown>;
    if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id) ||
        typeof title !== "string" || title.length > merchantTabTitleLimit || !title.trim() || /\p{Cc}/u.test(title) ||
        typeof body !== "string" || body.length > merchantTabBodyLimit || !body.trim() || body.includes("\0")) return null;
    const titleKey = title.trim().replace(/\s+/g, " ").toLowerCase();
    if (ids.has(id) || titles.has(titleKey)) return null;
    ids.add(id);
    titles.add(titleKey);
    tabs.push({ id, title: title.trim(), body: body.trim() });
  }
  return tabs;
}
