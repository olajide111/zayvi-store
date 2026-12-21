import { merchantVariantPrice, selectMerchantVariant } from "./merchant-variants";
import type { MerchantDelivery } from "./merchant-delivery";
import type { MerchantFirstProduct } from "./merchant-first-product";
import type { HammyMerchantListing } from "./hammy-merchant-catalogue";

export { parseMerchantCheckoutProduct } from "./merchant-first-product";

export const hammySquareTestAddress = {
  line1: "1 Test Street", line2: "", city: "London", region: "", postcode: "N1 1AA", countryCode: "GB",
} as const;

const hammySquareTestDelivery = {
  area: "UK Sandbox test delivery", fee: "3.95", minimumDays: 2, maximumDays: 5, revision: "hammy-square-test-v1",
};

export function parseHammySquareVariant(value: unknown) {
  return typeof value === "string" && /^HAM-[A-Z0-9-]{3,30}$/.test(value) ? value : null;
}

export function buildMerchantSquareQuote(
  storeId: string,
  product: Pick<MerchantFirstProduct, "market" | "name" | "price" | "variants"> | null | undefined,
  delivery: MerchantDelivery | null,
  productId?: string,
  variantSku?: string,
  useListingPrice = false,
) {
  if (product?.market !== "GB" || delivery?.market !== "GB" || !delivery.settings) return null;
  const manualVariant = selectMerchantVariant(product.variants, variantSku);
  if (manualVariant === null || (manualVariant && !productId)) return null;
  const price = Math.round(Number(useListingPrice ? product.price : merchantVariantPrice(product.price, product.variants, manualVariant?.sku)) * 100);
  const shipping = Math.round(Number(delivery.settings.fee) * 100);
  const total = price + shipping;
  if (!Number.isSafeInteger(total) || price <= 0 || shipping < 0) return null;
  return { storeId, product: product.name, productId, area: delivery.settings.area, price, shipping, total,
    revision: delivery.settings.revision, ...(manualVariant ? { manualVariant } : {}) };
}

export function buildHammySquareQuote(
  storeId: string, listing: HammyMerchantListing | undefined, delivery: MerchantDelivery | null, variantSku: string,
) {
  const variant = listing?.details?.variants.find(item => item.sku === variantSku && item.available);
  if (!listing || listing.status !== "active" || !variant || listing.ukPrice === null || delivery?.market !== "GB") return null;
  const quote = buildMerchantSquareQuote(
    storeId, { market: "GB", name: listing.name, price: listing.ukPrice },
    { market: "GB", settings: delivery.settings ?? hammySquareTestDelivery }, listing.id,
  );
  return quote ? { ...quote, variantSku, variantLabel: `${variant.colour} · ${variant.size}` } : null;
}
