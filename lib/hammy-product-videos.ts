/**
 * Optional "Watch" video per Hammy product.
 *
 * To add one: put the product id and the public TikTok link of YOUR video on one line below, for example
 *   'hammy-print-steady-always-long-sleeve': 'https://www.tiktok.com/@yourname/video/1234567890',
 * To remove one: delete its line. Products with no line show no video link.
 *
 * Only your own videos, or ones you have permission to share. Only https links to tiktok.com are shown.
 */
export const HAMMY_PRODUCT_VIDEOS: Record<string, string> = {
};

const TIKTOK_HOSTS = new Set(['tiktok.com', 'www.tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com', 'm.tiktok.com']);

/** Returns a safe https TikTok link for the product, or undefined. */
export function hammyProductVideo(productId: string, videos: Record<string, string> = HAMMY_PRODUCT_VIDEOS): string | undefined {
  const raw = videos[productId];
  if (!raw) return undefined;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' || url.username || url.password || !TIKTOK_HOSTS.has(url.hostname)) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}
