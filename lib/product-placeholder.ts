/** Temporary until Team 2 connects supplier photos. */
export const PRODUCT_PLACEHOLDER = '/placeholders/product.svg';
export const BANNER_PLACEHOLDER = '/placeholders/banner.svg';

export function productImage(src?: string | null): string {
  return src && src.trim() ? src : PRODUCT_PLACEHOLDER;
}
