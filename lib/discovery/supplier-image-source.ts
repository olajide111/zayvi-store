/** Which supplier photo links Zayvi may copy into its own storage (blocks anything else, including internal addresses). */
const HOSTS = [/(^|\.)cjdropshipping\.com$/i, /(^|\.)aliyuncs\.com$/i, /(^|\.)cjdrop\.com$/i];
export const MAX_SUPPLIER_IMAGE_BYTES = 5 * 1024 * 1024;
export const SUPPLIER_IMAGE_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/avif", "avif"],
]);

export function parseSupplierImageUrl(value: unknown): URL | null {
  if (typeof value !== "string" || value.length > 2000) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (!HOSTS.some((pattern) => pattern.test(url.hostname))) return null;
  return url;
}
