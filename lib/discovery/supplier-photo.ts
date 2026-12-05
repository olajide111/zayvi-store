/** Finds the supplier's original photo for a catalogue product from its approved discovery candidate. */
export type PhotoCandidate = { name?: unknown; imageUrl?: unknown };

const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Only https links are ever offered. Matching is on the full product name, ignoring case and punctuation. */
export function supplierPhotoFor(productName: string, candidates: unknown): string | null {
  const wanted = norm(productName || "");
  if (!wanted || !Array.isArray(candidates)) return null;
  for (const item of candidates as PhotoCandidate[]) {
    if (!item || typeof item.name !== "string" || typeof item.imageUrl !== "string") continue;
    if (norm(item.name) === wanted && /^https:\/\//i.test(item.imageUrl)) return item.imageUrl;
  }
  return null;
}

export type PhotoSource = "none" | "supplier" | "own" | "other";
export const PHOTO_SOURCE_LABEL: Record<PhotoSource, string> = {
  none: "No photo",
  supplier: "Supplier photo",
  own: "Own photo",
  other: "Other link",
};

/**
 * Works out where a product photo came from, with nothing stored. An exact match to the approved
 * supplier photo (or a known supplier image host) is "supplier"; a Zayvi upload (products/<file>) is "own".
 */
export function photoSource(imageUrl: string | null | undefined, supplierUrl?: string | null): PhotoSource {
  const url = (imageUrl || "").trim();
  if (!url) return "none";
  if (supplierUrl && url === supplierUrl) return "supplier";
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "other";
  }
  if (/(cjdropshipping|cjdrop|aliyuncs|alicdn)\./i.test(parsed.hostname)) return "supplier";
  if (/^\/products\/[^/]+\.(jpe?g|png|webp|avif)$/i.test(parsed.pathname)) return "own";
  return "other";
}
