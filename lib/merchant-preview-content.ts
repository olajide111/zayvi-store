export type MerchantPreviewCopy = {
  headline: string;
  intro: string;
  about?: string;
  contactEmail?: string;
  deliveryAndReturns?: string;
};

export const merchantContentLimit = 900;
export type MerchantPreviewContent = {
  draft: MerchantPreviewCopy | null;
  published: MerchantPreviewCopy | null;
  revision: string | null;
};

export function parseMerchantPreviewCopy(value: unknown): MerchantPreviewCopy | null {
  if (!value || typeof value !== "object") return null;
  const { headline, intro, about, contactEmail, deliveryAndReturns } = value as Record<string, unknown>;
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
  // The content is carried inside a size-limited signed operation.
  return new TextEncoder().encode(JSON.stringify(copy)).length <= 4500 ? copy : null;
}

function validSection(value: unknown) {
  return typeof value === "string" && value.length <= merchantContentLimit && !value.includes("\0");
}
