export const merchantMenuDestinations = {
  collection: { label: "Shop", anchor: "merchant-preview-collection" },
  about: { label: "About", anchor: "merchant-preview-about" },
  contact: { label: "Contact", anchor: "merchant-preview-contact" },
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
  return (copy?.menu ?? defaultMerchantMenu).filter(destination => available[destination])
    .map(destination => merchantMenuDestinations[destination]);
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
};

export const merchantContentLimit = 900;
export type MerchantPreviewContent = {
  draft: MerchantPreviewCopy | null;
  published: MerchantPreviewCopy | null;
  revision: string | null;
};

export function parseMerchantPreviewCopy(value: unknown): MerchantPreviewCopy | null {
  if (!value || typeof value !== "object") return null;
  const { headline, intro, about, contactEmail, deliveryAndReturns, menu } = value as Record<string, unknown>;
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
  // The content is carried inside a size-limited signed operation.
  return new TextEncoder().encode(JSON.stringify(copy)).length <= 4500 ? copy : null;
}

function validSection(value: unknown) {
  return typeof value === "string" && value.length <= merchantContentLimit && !value.includes("\0");
}
