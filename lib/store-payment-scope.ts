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
