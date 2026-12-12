import { isHammyReviewHost } from "./hammy-review-access";

/**
 * Which store is this request for, and may it use a payment connection?
 * The store comes from the host the server received, never from anything the browser sends.
 * A store takes payment only if it is named in that provider's approved list
 * (SQUARE_SANDBOX_STORE_IDS / KREDAL_TEST_STORE_IDS). The default list is "ola", the
 * launch pilot, so Hammy and any other store stay unconnected until Ola approves them.
 */
export type PaymentProvider = "square" | "kredal";
type Env = Record<string, string | undefined>;

export function storeIdForHost(hostHeader: string | null | undefined, env: Env = process.env): string | null {
  if (!hostHeader) return null;
  return isHammyReviewHost(hostHeader, env) ? "hammy" : "ola";
}

export function approvedStoreIds(provider: PaymentProvider, env: Env = process.env): string[] {
  const raw = provider === "square" ? env.SQUARE_SANDBOX_STORE_IDS : env.KREDAL_TEST_STORE_IDS;
  const list = (raw === undefined ? "ola" : raw).split(",").map((id) => id.trim().toLowerCase()).filter((id) => /^[a-z0-9-]{1,40}$/.test(id));
  return list;
}

export function storeMayUseConnection(storeId: string | null | undefined, provider: PaymentProvider, env: Env = process.env): boolean {
  if (!storeId) return false;
  return approvedStoreIds(provider, env).includes(storeId.trim().toLowerCase());
}

/** Payment store for a saved order. "main" (or no store, from before stores were recorded) is Ola; anything unknown gets none. */
export function paymentStoreIdForOrder(storeSlug: string | null | undefined): string | null {
  if (storeSlug === undefined || storeSlug === null || storeSlug === "main") return "ola";
  if (storeSlug === "hammy") return "hammy";
  return null;
}

export type OrderStoreDecision = { ok: true; storeSlug: "main" | "hammy" } | { ok: false; status: 400 | 403; error: string };

/**
 * Which store an order is created for. Decided on the server: Ola's store is the default; Hammy only for a signed-in
 * staff member who asks for it, and never mixed with the host the request arrived on.
 */
export function orderStoreForRequest(input: { host: string | null | undefined; requested: unknown; isStaff: boolean; env?: Env }): OrderStoreDecision {
  const hostStore = storeIdForHost(input.host, input.env ?? process.env);
  const requested = input.requested;
  if (requested !== undefined && requested !== null && requested !== "main" && requested !== "hammy") {
    return { ok: false, status: 400, error: "Unknown store." };
  }
  const wanted = requested === "hammy" || (requested === undefined || requested === null) && hostStore === "hammy" ? "hammy" : "main";
  if (hostStore === "hammy" && requested === "main") return { ok: false, status: 400, error: "Unknown store." };
  if (wanted === "hammy" && !input.isStaff) return { ok: false, status: 403, error: "Hammy test checkout is private." };
  return { ok: true, storeSlug: wanted };
}
