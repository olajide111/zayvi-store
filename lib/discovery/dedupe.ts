/**
 * Deduplication: normalise titles, brands and identifiers, then merge
 * observations that describe the same product. A merge keeps every source
 * record and every observation; nothing is discarded.
 *
 * Merge rules, in order:
 * 1. Same valid GTIN (UPC-A, EAN-8, EAN-13 and GTIN-14 are compared as GTIN-14).
 * 2. Same supplier + supplier SKU (the inventory-sync matching rule).
 * 3. Same supplier + supplier product reference (externalProductId).
 * 4. Fuzzy title match: Dice similarity of character bigrams of the normalised
 *    titles >= FUZZY_MERGE_THRESHOLD (0.85), brands equal or one missing, and
 *    no conflicting GTINs. Pairs from POSSIBLE_DUPLICATE_THRESHOLD (0.70) up to
 *    the merge threshold are not merged; they are listed as possible
 *    duplicates for a human to check.
 * Two observations with different valid GTINs are never fuzzy-merged.
 */

import type {
  CandidateObservation,
  DiscoveryMarket,
  MergeLogEntry,
  MergeReason,
  PossibleDuplicate,
  ProductCandidate,
  SourceRecord,
} from "./types";
import { compareStrings, round, stableHash, uniqueSorted } from "./util";

export const FUZZY_MERGE_THRESHOLD = 0.85;
export const POSSIBLE_DUPLICATE_THRESHOLD = 0.7;

const TITLE_STOPWORDS = new Set(["the", "a", "an", "for", "with", "and", "of", "new"]);
const BRAND_SUFFIXES = new Set(["ltd", "limited", "inc", "co", "plc", "llc", "gmbh", "company"]);

function basicNormalise(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9.]+/g, " ")
    // Keep decimal points ("1.5l"); drop every other dot.
    .replace(/\.+/g, (dots, offset: number, whole: string) =>
      dots === "." && /\d/.test(whole[offset - 1] ?? "") && /\d/.test(whole[offset + 1] ?? "") ? "." : " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Lower case, no accents or punctuation, units joined ("500 ml" -> "500ml"), stopwords removed. */
export function normaliseTitle(title: string): string {
  return basicNormalise(title)
    .replace(/(\d+(?:\.\d+)?) (ml|l|g|kg|cm|mm|m|oz|lb|w|mah|pcs|pc|pack)\b/g, "$1$2")
    .split(" ")
    .filter((token) => token && !TITLE_STOPWORDS.has(token))
    .join(" ");
}

export function normaliseBrand(brand: string | undefined): string | undefined {
  if (!brand) return undefined;
  const tokens = basicNormalise(brand)
    .split(" ")
    .filter((token) => token && !BRAND_SUFFIXES.has(token));
  return tokens.length ? tokens.join(" ") : undefined;
}

export function normaliseSku(sku: string): string {
  return sku.toUpperCase().replace(/[\s\-_.\/]+/g, "");
}

function gtinCheckDigitValid(digits: string): boolean {
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let index = 0; index < body.length; index += 1) {
    const digit = Number(body[body.length - 1 - index]);
    sum += digit * (index % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

/**
 * Returns a GTIN-14 string, or null when the value is not a valid GTIN.
 * UPC-A (12), EAN-8 (8), EAN-13 (13) and GTIN-14 (14) are accepted.
 */
export function normaliseGtin(value: string | undefined): string | null {
  if (!value) return null;
  const digits = value.replace(/[\s-]/g, "");
  if (!/^\d+$/.test(digits) || ![8, 12, 13, 14].includes(digits.length)) return null;
  if (!gtinCheckDigitValid(digits)) return null;
  return digits.padStart(14, "0");
}

function bigrams(value: string): Map<string, number> {
  const compact = value.replace(/\s+/g, " ");
  const result = new Map<string, number>();
  for (let index = 0; index < compact.length - 1; index += 1) {
    const pair = compact.slice(index, index + 2);
    result.set(pair, (result.get(pair) ?? 0) + 1);
  }
  return result;
}

/** Sørensen–Dice similarity of character bigrams, 0..1. Inputs should be normalised. */
export function titleSimilarity(a: string, b: string): number {
  if (a === b) return a.length ? 1 : 0;
  const left = bigrams(a);
  const right = bigrams(b);
  let overlap = 0;
  let total = 0;
  for (const count of left.values()) total += count;
  for (const count of right.values()) total += count;
  for (const [pair, count] of left) overlap += Math.min(count, right.get(pair) ?? 0);
  return total ? (2 * overlap) / total : 0;
}

type Prepared = {
  observation: CandidateObservation;
  title: string;
  brand?: string;
  gtin: string | null;
  invalidGtin?: string;
  skuKey?: string;
  refKey?: string;
};

function prepare(observation: CandidateObservation): Prepared {
  const { identifiers } = observation;
  const gtin = normaliseGtin(identifiers.gtin);
  return {
    observation,
    title: normaliseTitle(observation.title),
    brand: normaliseBrand(observation.brand),
    gtin,
    ...(identifiers.gtin && !gtin ? { invalidGtin: identifiers.gtin } : {}),
    ...(identifiers.supplierId && identifiers.supplierSku
      ? { skuKey: identifiers.supplierId + "::" + normaliseSku(identifiers.supplierSku) }
      : {}),
    ...(identifiers.supplierId && identifiers.supplierRef
      ? { refKey: identifiers.supplierId + "::" + identifiers.supplierRef.trim() }
      : {}),
  };
}

class UnionFind {
  private parent: number[];
  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, index) => index);
  }
  find(index: number): number {
    while (this.parent[index] !== index) {
      this.parent[index] = this.parent[this.parent[index]];
      index = this.parent[index];
    }
    return index;
  }
  union(a: number, b: number): boolean {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA === rootB) return false;
    // Lower index wins, so results do not depend on call order.
    if (rootA < rootB) this.parent[rootB] = rootA;
    else this.parent[rootA] = rootB;
    return true;
  }
}

export type DedupeOptions = {
  fuzzyMergeThreshold?: number;
  possibleDuplicateThreshold?: number;
};

/**
 * Groups observations into candidates. Deterministic: observations are sorted
 * by observationId first, so input order does not change the result.
 */
export function deduplicateObservations(
  observations: CandidateObservation[],
  records: SourceRecord[],
  options: DedupeOptions = {},
): ProductCandidate[] {
  const mergeAt = options.fuzzyMergeThreshold ?? FUZZY_MERGE_THRESHOLD;
  const flagAt = options.possibleDuplicateThreshold ?? POSSIBLE_DUPLICATE_THRESHOLD;
  const recordByKey = new Map(records.map((record) => [record.recordKey, record]));
  const unique = new Map<string, CandidateObservation>();
  for (const item of observations) unique.set(item.observationId, item);
  const prepared = Array.from(unique.values())
    .sort((a, b) => compareStrings(a.observationId, b.observationId))
    .map(prepare);
  for (const item of prepared) {
    if (!recordByKey.has(item.observation.sourceRecordKey)) {
      throw new Error(`Observation ${item.observation.observationId} has no source record; provenance is required.`);
    }
  }

  const groups = new UnionFind(prepared.length);
  const log: Array<MergeLogEntry & { root?: number }> = [];
  const link = (a: number, b: number, reason: MergeReason, similarity?: number) => {
    if (groups.union(a, b)) {
      log.push({
        reason,
        observationIds: [prepared[a].observation.observationId, prepared[b].observation.observationId],
        ...(similarity !== undefined ? { similarity: round(similarity, 3) } : {}),
      });
    }
  };

  // Exact identifier matches.
  const keyed: Array<[MergeReason, (item: Prepared) => string | null | undefined]> = [
    ["gtin", (item) => item.gtin],
    ["supplier_sku", (item) => item.skuKey],
    ["supplier_ref", (item) => item.refKey],
  ];
  for (const [reason, keyOf] of keyed) {
    const first = new Map<string, number>();
    prepared.forEach((item, index) => {
      const key = keyOf(item);
      if (!key) return;
      const existing = first.get(key);
      if (existing === undefined) first.set(key, index);
      else link(existing, index, reason);
    });
  }

  // Fuzzy title matches; GTIN conflicts are checked at group level.
  const groupGtins = (root: number) =>
    new Set(prepared.filter((_, index) => groups.find(index) === root).map((item) => item.gtin).filter(Boolean));
  const nearMisses: Array<{ a: number; b: number; similarity: number }> = [];
  for (let a = 0; a < prepared.length; a += 1) {
    for (let b = a + 1; b < prepared.length; b += 1) {
      const left = prepared[a];
      const right = prepared[b];
      if (groups.find(a) === groups.find(b)) continue;
      if (left.brand && right.brand && left.brand !== right.brand) continue;
      const similarity = titleSimilarity(left.title, right.title);
      if (similarity < flagAt) continue;
      const gtinsA = groupGtins(groups.find(a));
      const gtinsB = groupGtins(groups.find(b));
      const conflict = gtinsA.size > 0 && gtinsB.size > 0 && ![...gtinsA].some((gtin) => gtinsB.has(gtin));
      if (similarity >= mergeAt && !conflict) link(a, b, "fuzzy_title", similarity);
      else nearMisses.push({ a, b, similarity });
    }
  }

  // Build candidates.
  const members = new Map<number, number[]>();
  prepared.forEach((_, index) => {
    const root = groups.find(index);
    members.set(root, [...(members.get(root) ?? []), index]);
  });
  const candidateIdByRoot = new Map<number, string>();
  const candidates: ProductCandidate[] = [];
  for (const [root, indexes] of members) {
    const items = indexes.map((index) => prepared[index]);
    const gtins = uniqueSorted(items.map((item) => item.gtin).filter((value): value is string => Boolean(value)));
    const refs = uniqueSorted(items.map((item) => item.refKey).filter((value): value is string => Boolean(value)));
    const anchor = gtins[0] ? "gtin:" + gtins[0] : refs[0] ? "ref:" + refs[0] : "obs:" + items[0].observation.observationId;
    const candidateId = "cand_" + stableHash(anchor);
    candidateIdByRoot.set(root, candidateId);

    // Title: most common normalised title; ties -> alphabetically first original title.
    const titleCounts = new Map<string, number>();
    for (const item of items) titleCounts.set(item.title, (titleCounts.get(item.title) ?? 0) + 1);
    const chosen = [...items].sort((a, b) => {
      const byCount = (titleCounts.get(b.title) ?? 0) - (titleCounts.get(a.title) ?? 0);
      return byCount || compareStrings(a.observation.title, b.observation.title);
    })[0];
    const brandItem = items.find((item) => item.brand);
    const categoryItem = items.find((item) => item.observation.category);
    const ids = new Set(items.map((item) => item.observation.observationId));

    candidates.push({
      candidateId,
      title: chosen.observation.title,
      normalisedTitle: chosen.title,
      ...(brandItem ? { brand: brandItem.observation.brand, normalisedBrand: brandItem.brand } : {}),
      ...(categoryItem ? { category: categoryItem.observation.category } : {}),
      markets: uniqueSorted(items.map((item) => item.observation.market)) as DiscoveryMarket[],
      identifiers: {
        gtins,
        supplierSkus: uniqueSorted(items.map((item) => item.skuKey).filter((value): value is string => Boolean(value))),
        supplierRefs: refs,
        listingRefs: uniqueSorted(
          items.map((item) => item.observation.identifiers.listingRef).filter((value): value is string => Boolean(value)),
        ),
      },
      invalidIdentifiers: uniqueSorted(
        items.map((item) => item.invalidGtin).filter((value): value is string => Boolean(value)).map((value) => "gtin:" + value),
      ),
      observations: items.map((item) => item.observation),
      sources: uniqueSorted(items.map((item) => item.observation.sourceRecordKey)).map((key) => recordByKey.get(key) as SourceRecord),
      mergeLog: log
        .filter((entry) => ids.has(entry.observationIds[0]))
        .map(({ reason, observationIds, similarity }) => ({ reason, observationIds, ...(similarity !== undefined ? { similarity } : {}) })),
      possibleDuplicates: [],
      status: "pending_review",
    });
  }

  const byId = new Map(candidates.map((candidate) => [candidate.candidateId, candidate]));
  for (const miss of nearMisses) {
    const left = candidateIdByRoot.get(groups.find(miss.a)) as string;
    const right = candidateIdByRoot.get(groups.find(miss.b)) as string;
    if (left === right) continue;
    const note =
      miss.similarity >= mergeAt
        ? "Titles match closely but the products carry different GTINs; not merged."
        : `Titles are similar (${round(miss.similarity, 2)}) but below the merge threshold (${mergeAt}); check by hand.`;
    const add = (from: string, to: string) => {
      const candidate = byId.get(from) as ProductCandidate;
      if (!candidate.possibleDuplicates.some((entry: PossibleDuplicate) => entry.otherCandidateId === to)) {
        candidate.possibleDuplicates.push({ otherCandidateId: to, similarity: round(miss.similarity, 3), note });
      }
    };
    add(left, right);
    add(right, left);
  }
  for (const candidate of candidates) {
    candidate.possibleDuplicates.sort((a, b) => compareStrings(a.otherCandidateId, b.otherCandidateId));
  }
  return candidates.sort((a, b) => compareStrings(a.candidateId, b.candidateId));
}
