import { hammyCatalogueUuid } from "./hammy-catalogue-ids";
import { HAMMY_VARIANT_MAP } from "./hammy-fulfilment-map";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const sku = /^HAM-[A-Z0-9-]{3,30}$/;
const maximumVariants = 60;
export const hammyDescriptionLimit = 1000;

const mappedVariants = HAMMY_VARIANT_MAP.filter(item => item.status === "sellable");
export const hammyEditableProducts = [...new Set(mappedVariants.map(item => item.productId))].map(hammyCatalogueUuid);

export function hammyMappedSkus(productId: string) {
  return mappedVariants.filter(item => item.productId === productId).map(item => item.sku);
}

export type HammyListingEdit = {
  id: string;
  revision: string | null;
  description: string;
  pricePence: number;
  disabledSkus: string[];
};
export type HammyListingSave = "saved" | "conflict" | "unavailable";
export type HammyPreviewVariant = { sku: string; colour: string; size: string; available: boolean };
export type HammyListingDetails = {
  productSlug: string;
  revision: string | null;
  description: string | null;
  variants: HammyPreviewVariant[];
};

export function hammyPricePence(value: unknown) {
  if (typeof value !== "string" || !/^\d{1,4}(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().split(".");
  const pence = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return pence > 0 && pence <= 100_000 ? pence : null;
}

export function parseHammyListingEdit(value: unknown): HammyListingEdit | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { id, revision, description, pricePence, disabledSkus } = value as Record<string, unknown>;
  if (typeof id !== "string" || !uuid.test(id) ||
      (revision !== null && (typeof revision !== "string" || !uuid.test(revision))) ||
      typeof description !== "string" || description.length > hammyDescriptionLimit || description.includes("\0") ||
      typeof pricePence !== "number" || !Number.isInteger(pricePence) || pricePence < 1 || pricePence > 100_000 ||
      !Array.isArray(disabledSkus) || disabledSkus.length > maximumVariants || new Set(disabledSkus).size !== disabledSkus.length ||
      !disabledSkus.every((value): value is string => typeof value === "string" && sku.test(value))) return null;
  return { id, revision, description: description.trim(), pricePence, disabledSkus };
}

export function isHammyListingDetails(value: unknown): value is HammyListingDetails {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { productSlug, revision, description, variants } = value as Record<string, unknown>;
  return typeof productSlug === "string" && /^hammy-print-[a-z0-9-]{1,60}$/.test(productSlug) &&
    (revision === null || (typeof revision === "string" && uuid.test(revision))) &&
    (description === null || (typeof description === "string" && description.length <= hammyDescriptionLimit)) &&
    Array.isArray(variants) && variants.length <= maximumVariants && variants.every(variant =>
      variant && typeof variant === "object" && typeof variant.sku === "string" && sku.test(variant.sku) &&
      typeof variant.colour === "string" && typeof variant.size === "string" && typeof variant.available === "boolean");
}
