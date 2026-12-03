export type MerchantPreviewCopy = { headline: string; intro: string };
export type MerchantPreviewContent = {
  draft: MerchantPreviewCopy | null;
  published: MerchantPreviewCopy | null;
  revision: string | null;
};

export function parseMerchantPreviewCopy(value: unknown): MerchantPreviewCopy | null {
  if (!value || typeof value !== "object") return null;
  const { headline, intro } = value as Record<string, unknown>;
  if (typeof headline !== "string" || !headline.trim() || headline.length > 100 || /[\r\n\0]/.test(headline) ||
      typeof intro !== "string" || intro.length > 600 || intro.includes("\0") || !intro.trim()) return null;
  return { headline: headline.trim(), intro: intro.trim() };
}
