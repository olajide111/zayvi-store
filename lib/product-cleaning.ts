/**
 * First-version product data cleaning utilities.
 * Deterministic rules only — no AI calls yet.
 * Used by storefront display and can be reused in discovery/approval flows.
 */

export function cleanProductTitle(rawTitle: string, maxLength = 65): string {
  if (!rawTitle) return "Untitled product";

  let title = rawTitle.trim();

  // Remove common supplier noise
  title = title
    .replace(/\b(wholesale|dropshipping|supplier|factory|oem|odm)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s\-\|]+|[\s\-\|]+$/g, "")
    .trim();

  // Basic title case for consistency (simple version)
  title = title
    .toLowerCase()
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

  if (title.length > maxLength) {
    title = title.slice(0, maxLength - 1).trim() + "…";
  }

  return title || "Untitled product";
}

export function cleanProductDescription(rawDesc: string | null | undefined, maxLength = 140): string {
  if (!rawDesc) return "";

  let desc = rawDesc.trim().replace(/\s{2,}/g, " ");

  // Strip simple HTML tags
  desc = desc.replace(/<[^>]*>/g, "");

  if (desc.length > maxLength) {
    desc = desc.slice(0, maxLength - 1).trim() + "…";
  }

  return desc;
}

export function getProductImageFallback(product: {
  name?: string;
  category?: string;
  emoji?: string;
}): string {
  // Simple SVG placeholder as data URI (or return empty so component handles it)
  // For now return empty string — component will show a styled placeholder
  return "";
}

export function hasValidImage(url?: string | null): boolean {
  if (!url) return false;
  return url.startsWith("http") || url.startsWith("/") || url.startsWith("data:");
}
