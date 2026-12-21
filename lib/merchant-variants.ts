export type MerchantVariantSelection = { sku: string; size: string };
export type MerchantVariant = MerchantVariantSelection & { stock: number; price?: string; sizeNote?: string };
export type PreviewMerchantVariant = MerchantVariant & {
  stockCheckHref?: string;
  stockCheck?: () => Promise<string>;
  stockCheckAt?: number;
};

export const maxMerchantVariants = 12;
export const maxMerchantVariantStock = 999999;

export function parseMerchantVariantSku(value: unknown) {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(value) ? value : null;
}

export function parseMerchantVariantSelection(value: unknown): MerchantVariantSelection | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { sku, size } = value as Record<string, unknown>;
  const parsedSku = parseMerchantVariantSku(typeof sku === "string" ? sku.trim() : sku);
  if (!parsedSku || typeof size !== "string" || !size.trim() || size.length > 48 || /\p{Cc}/u.test(size)) return null;
  return { sku: parsedSku, size: size.trim() };
}

export function parseMerchantVariants(value: unknown): MerchantVariant[] | null {
  if (!Array.isArray(value) || value.length > maxMerchantVariants) return null;
  const result: MerchantVariant[] = [];
  const skus = new Set<string>();
  const sizes = new Set<string>();
  for (const item of value) {
    const selection = parseMerchantVariantSelection(item);
    const stock = item?.stock;
    const price = item?.price;
    const sizeNote = item?.sizeNote;
    if (price !== undefined && (typeof price !== "string" || !/^\d{1,8}(?:\.\d{1,2})?$/.test(price) || Number(price) <= 0)) return null;
    if (sizeNote !== undefined && (typeof sizeNote !== "string" || sizeNote.length > 100 || /\p{Cc}/u.test(sizeNote))) return null;
    if (!selection || !Number.isInteger(stock) || stock < 0 || stock > maxMerchantVariantStock) return null;
    const sku = selection.sku.toLowerCase();
    const size = selection.size.toLowerCase();
    if (skus.has(sku) || sizes.has(size)) return null;
    skus.add(sku);
    sizes.add(size);
    result.push({
      ...selection, stock, ...(price !== undefined ? { price: Number(price).toFixed(2) } : {}),
      ...(sizeNote?.trim() ? { sizeNote: sizeNote.trim() } : {}),
    });
  }
  return result;
}

// Undefined means the listing has no size picker. Null means the requested choice cannot be bought.
export function selectMerchantVariant(variants: MerchantVariant[] | undefined, sku?: string): MerchantVariantSelection | undefined | null {
  if (!variants?.length && sku === undefined) return undefined;
  const variant = variants?.find(item => item.sku === sku && item.stock > 0);
  return variant ? { sku: variant.sku, size: variant.size } : null;
}

export function merchantVariantPrice(basePrice: string, variants: MerchantVariant[] | undefined, sku?: string) {
  return variants?.find(variant => variant.sku === sku && variant.stock > 0)?.price ?? basePrice;
}

export function previewVariantBagId(productId: string, sku?: string) {
  return sku ? `${productId}:${sku}` : productId;
}
