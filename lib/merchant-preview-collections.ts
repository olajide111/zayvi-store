import { createHash } from "node:crypto";

export function merchantCategoryKey(value: string) {
  return value.normalize("NFKD").toLowerCase()
    .replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function merchantCollections(cards: ReadonlyArray<{ category: string }>, declared: readonly string[] = []) {
  const names = [...new Set(cards.map(card => card.category))].sort((a, b) => a.localeCompare(b, "en"));
  const featured = new Map<string, string>();
  for (const name of declared) {
    const key = merchantCategoryKey(name);
    if (key && !featured.has(key)) featured.set(key, name);
  }
  return [...featured.values(), ...names.filter(name => !featured.has(merchantCategoryKey(name)))]
    .map(name => {
      const label = name.normalize("NFKD").toLowerCase()
        .replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const suffix = createHash("sha256").update(name).digest("hex").slice(0, 16);
      return { name, slug: `${label || "collection"}-${suffix}` };
    });
}
