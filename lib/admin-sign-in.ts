import { kredalTestReturnPath, returnedKredalOrderId } from "./kredal-test-return";

/** Shared, client-safe helpers for the admin sign-in page (no Node APIs). */

export const ADMIN_DEFAULT_DESTINATION = "/admin/dashboard";

/**
 * `?next=` is a keyword, never a URL or path: only these named internal admin
 * pages can be chosen, so the sign-in page cannot become an open redirect.
 */
const nextDestinations: Readonly<Record<string, string>> = Object.freeze({
  dashboard: "/admin/dashboard",
  setup: "/admin/get-started",
  "product-images": "/admin/product-images",
  payments: "/admin/payments",
});

export function adminSignInDestination(next: unknown, orderId?: unknown): string {
  if (typeof next !== "string" || !Object.hasOwn(nextDestinations, next)) return ADMIN_DEFAULT_DESTINATION;
  if (next === "payments") {
    const id = returnedKredalOrderId(orderId);
    return id ? kredalTestReturnPath(id) : nextDestinations.payments;
  }
  return nextDestinations[next];
}

export const ADMIN_WRONG_PASSWORD = "Incorrect password.";

export function adminTooManyAttemptsMessage(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil((Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : 60) / 60));
  return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

/** Friendly message for a failed sign-in response (used by the login form). */
export function adminSignInErrorMessage(status: number, retryAfterHeader: string | null, serverMessage?: unknown): string {
  if (status === 429) {
    const value = Number(retryAfterHeader);
    return adminTooManyAttemptsMessage(Number.isFinite(value) && value > 0 ? value : 60);
  }
  return typeof serverMessage === "string" && serverMessage ? serverMessage : "Unable to sign in. Try again.";
}
