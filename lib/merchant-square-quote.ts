import type { MerchantDelivery } from "./merchant-delivery";
import type { MerchantFirstProduct } from "./merchant-first-product";
import type { HammyMerchantListing } from "./hammy-merchant-catalogue";

export { parseMerchantCheckoutProduct } from "./merchant-first-product";

export const hammySquareTestAddress = {
  line1: "1 Test Street", line2: "", city: "London", region: "", postcode: "N1 1AA", countryCode: "GB",
} as const;

export function parseHammySquareVariant(value: unknown) {
  return typeof value === "string" && /^HAM-[A-Z0-9-]{3,30}$/.test(value) ? value : null;
}

export function buildMerchantSquareQuote(
  storeId: string,
  product: Pick<MerchantFirstProduct, "market" | "name" | "price"> | null | undefined,
  delivery: MerchantDelivery | null,
  productId?: string,
) {
  if (product?.market !== "GB" || delivery?.market !== "GB" || !delivery.settings) return null;
  const price = Math.round(Number(product.price) * 100);
  const shipping = Math.round(Number(delivery.settings.fee) * 100);
  const total = price + shipping;
  if (!Number.isSafeInteger(total) || price <= 0 || shipping < 0) return null;
  return { storeId, product: product.name, productId, area: delivery.settings.area, price, shipping, total,
    revision: delivery.settings.revision };
}

export function buildHammySquareQuote(
  storeId: string, listing: HammyMerchantListing | undefined, delivery: MerchantDelivery | null, variantSku: string,
) {
  const variant = listing?.details?.variants.find(item => item.sku === variantSku && item.available);
  if (!listing || listing.status !== "active" || !variant || listing.ukPrice === null) return null;
  const quote = buildMerchantSquareQuote(
    storeId, { market: "GB", name: listing.name, price: listing.ukPrice }, delivery, listing.id,
  );
  return quote ? { ...quote, variantSku, variantLabel: `${variant.colour} · ${variant.size}` } : null;
}
