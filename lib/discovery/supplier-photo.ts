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
