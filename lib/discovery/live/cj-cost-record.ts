import type { CjProductCheckOutcome } from "@/lib/discovery/live/cj-product-check";

/** At most eight products per call, matching the commerce API. */
export const MAX_COST_OBSERVATIONS = 8;

export type CostObservation = { externalProductId: string; usdUnitCost: number };

/** Only prices CJ actually returned. A product CJ could not return, or sent without a price, records nothing. */
export function costObservations(outcomes: CjProductCheckOutcome[]): CostObservation[] {
  const seen = new Set<string>();
  const out: CostObservation[] = [];
  for (const outcome of outcomes) {
    if (!outcome.ok || seen.has(outcome.externalProductId)) continue;
    const usd = outcome.check.usdCost;
    if (usd === null || !Number.isFinite(usd) || usd < 0 || usd >= 1e9) continue;
    seen.add(outcome.externalProductId);
    out.push({ externalProductId: outcome.externalProductId, usdUnitCost: usd });
    if (out.length === MAX_COST_OBSERVATIONS) break;
  }
  return out;
}

type Post = (path: string, body: unknown) => Promise<{ ok: boolean; data?: unknown }>;

/**
 * Saves the checked prices as "latest CJ cost" on the approved CJ products (UK market). Best effort:
 * the check itself never fails because saving did. Returns how many products the server updated,
 * or null when nothing was saved (no prices, the commerce API is not updated yet, or it errored).
 * Equal or older observations are ignored by the server, so a repeat is harmless.
 */
export async function recordCjCostObservations(post: Post, outcomes: CjProductCheckOutcome[], now: Date = new Date()): Promise<number | null> {
  const items = costObservations(outcomes);
  if (items.length === 0) return null;
  try {
    const result = await post("/discovery-candidates/cj-cost-refresh", { marketCode: "GB", observedAt: now.toISOString(), items });
    if (!result.ok) return null;
    const updates = (result.data as { updates?: unknown } | null)?.updates;
    return Array.isArray(updates) ? updates.length : null;
  } catch {
    return null;
  }
}
