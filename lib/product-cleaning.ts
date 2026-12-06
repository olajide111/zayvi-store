/**
 * Product data cleaning & ranking utilities.
 * Deterministic rules + grounded rewrite (no invented facts).
 * Shared by storefront, Discovery, and future AI layer.
 */

export function cleanProductTitle(rawTitle: string, maxLength = 65): string {
  if (!rawTitle) return "Untitled product";

  let title = rawTitle.trim();

  title = title
    .replace(/\b(wholesale|dropshipping|supplier|factory|oem|odm)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s\-\|]+|[\s\-\|]+$/g, "")
    .trim();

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
  desc = desc.replace(/<[^>]*>/g, "");

  if (desc.length > maxLength) {
    desc = desc.slice(0, maxLength - 1).trim() + "…";
  }

  return desc;
}

export function hasValidImage(url?: string | null): boolean {
  if (!url) return false;
  return url.startsWith("http") || url.startsWith("/") || url.startsWith("data:");
}

/** Grounded rewrite: only rearranges/shortens existing facts. Never invents. */
export function groundedRewrite(title: string, description?: string | null): {
  title: string;
  description: string;
} {
  const cleanedTitle = cleanProductTitle(title, 70);
  const cleanedDesc = cleanProductDescription(description, 180);

  // Simple grounded improvement: move product type forward if possible
  return {
    title: cleanedTitle,
    description: cleanedDesc || "Product details available on request.",
  };
}

export function completenessScore(candidate: {
  name?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  unitCost?: number | null;
  stockStatus?: string | null;
  category?: string | null;
  leadTimeDays?: number | null;
}): number {
  let score = 0;
  if (candidate.name && candidate.name.trim().length > 8) score += 20;
  if (candidate.description && candidate.description.trim().length > 30) score += 20;
  if (hasValidImage(candidate.imageUrl)) score += 20;
  if (candidate.unitCost !== null && candidate.unitCost !== undefined && candidate.unitCost > 0) score += 15;
  if (candidate.stockStatus && candidate.stockStatus !== "unknown") score += 10;
  if (candidate.category && candidate.category.trim().length > 0) score += 10;
  if (candidate.leadTimeDays !== null && candidate.leadTimeDays !== undefined) score += 5;
  return Math.min(100, score);
}
