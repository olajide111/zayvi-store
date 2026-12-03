/**
 * Zayvi product discovery library (review-first).
 *
 * Pipeline: connectors -> deduplicate -> forecast -> score -> rank -> human review.
 * Nothing exported here publishes a product, sets a customer price or
 * approves a supplier. See docs/team-two/discovery.md.
 */

import type { ImportResult } from "./connectors";
import { deduplicateObservations, type DedupeOptions } from "./dedupe";
import type { ProductCandidate } from "./types";

export * from "./types";
export * from "./connectors";
export * from "./dedupe";
export * from "./forecast";
export * from "./scoring";
export * from "./ranking";
export * from "./review";

/** Combines one or more imports and deduplicates them into candidates. */
export function buildCandidates(imports: ImportResult[], options?: DedupeOptions): ProductCandidate[] {
  return deduplicateObservations(
    imports.flatMap((item) => item.observations),
    imports.flatMap((item) => item.records),
    options,
  );
}
