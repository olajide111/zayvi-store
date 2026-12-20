import { createHash } from "node:crypto";
import { merchantCategoryKey, type MerchantCollectionEntry } from "./merchant-preview-content";

export { merchantCategoryKey } from "./merchant-preview-content";

export function merchantCollections(cards: ReadonlyArray<{ category: string }>, declared: readonly (string | MerchantCollectionEntry)[] = []) {
  const names = [...new Set(cards.map(card => card.category))].sort((a, b) => a.localeCompare(b, "en"));
  const featured = new Map<string, MerchantCollectionEntry>();
  for (const item of declared) {
    const entry = typeof item === "string" ? { name: item, category: item } : item;
    const key = merchantCategoryKey(entry.category);
    if (key && !featured.has(key)) featured.set(key, entry);
  }
  const automatic = names.filter(name => !featured.has(merchantCategoryKey(name))).map(name => ({ name, category: name }));
  return [...featured.values(), ...automatic]
    .map(({ name, category }) => {
      const label = category.normalize("NFKD").toLowerCase()
        .replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const suffix = createHash("sha256").update(category).digest("hex").slice(0, 16);
      return { name, category, slug: `${label || "collection"}-${suffix}` };
    });
}
