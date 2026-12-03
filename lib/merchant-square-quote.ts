import type { MerchantDelivery } from "./merchant-delivery";
import type { MerchantFirstProduct } from "./merchant-first-product";

export function parseMerchantCheckoutProduct(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value) ? value : null;
}

export function buildMerchantSquareQuote(
  storeId: string,
  product: MerchantFirstProduct | null | undefined,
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
