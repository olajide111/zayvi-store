import { squareSandboxConfigured } from "@/lib/merchant-preview-connection";
import { storeMayUseConnection } from "@/lib/store-payment-scope";

export type CheckoutMarket = "GB" | "NG";

export type CheckoutConnection =
  | { available: true; provider: "square" | "kredal"; currency: "GBP" | "NGN" }
  | { available: false; provider: "square" | "kredal"; currency: "GBP" | "NGN"; reason: string; message: string };

export const paymentUnavailableMessage =
  "Payment is not available for this store right now. Nothing has been charged. Please try again later or contact the store.";

type Dependencies = {
  /** The store this request is for, taken from the server-received host. Missing means unavailable. */
  storeId?: string | null;
  env?: Record<string, string | undefined>;
  /** Required for NG; passed by server routes so this module stays free of server-only code. */
  loadKredalConnection?: () => Promise<string>;
};

/**
 * One place that decides whether a store may take payment for a market.
 * UK (GBP) uses Square; Nigeria (NGN) uses Kredal Pay. The checkout offers
 * payment only when this resolves as available, and every payment route calls
 * it again before talking to the provider.
 */
export async function resolveCheckoutConnection(market: CheckoutMarket, deps: Dependencies = {}): Promise<CheckoutConnection> {
  const env = deps.env ?? process.env;

  if (market === "GB") {
    if (!storeMayUseConnection(deps.storeId, "square", env)) {
      return { available: false, provider: "square", currency: "GBP", reason: "store_not_connected", message: paymentUnavailableMessage };
    }
    if (squareSandboxConfigured(env)) return { available: true, provider: "square", currency: "GBP" };
    return { available: false, provider: "square", currency: "GBP", reason: "square_not_configured", message: paymentUnavailableMessage };
  }

  if (!storeMayUseConnection(deps.storeId, "kredal", env)) {
    return { available: false, provider: "kredal", currency: "NGN", reason: "store_not_connected", message: paymentUnavailableMessage };
  }
  if (env.VERCEL_ENV === "production" || env.KREDAL_MODE !== "test") {
    return { available: false, provider: "kredal", currency: "NGN", reason: "kredal_not_approved_for_this_environment", message: paymentUnavailableMessage };
  }
  try {
    if (!deps.loadKredalConnection) throw new Error("No Kredal connection reader.");
    await deps.loadKredalConnection();
    return { available: true, provider: "kredal", currency: "NGN" };
  } catch {
    return { available: false, provider: "kredal", currency: "NGN", reason: "kredal_connection_not_active", message: paymentUnavailableMessage };
  }
}
