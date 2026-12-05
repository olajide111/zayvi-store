import { createHash } from "node:crypto";

export function merchantCollections(cards: ReadonlyArray<{ category: string }>) {
  return [...new Set(cards.map(card => card.category))]
    .sort((a, b) => a.localeCompare(b, "en"))
    .map(name => {
      const label = name.normalize("NFKD").toLowerCase()
        .replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const suffix = createHash("sha256").update(name).digest("hex").slice(0, 16);
      return { name, slug: `${label || "collection"}-${suffix}` };
    });
}
