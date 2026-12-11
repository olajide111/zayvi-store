import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";

/**
 * Team Two guard: every API route must either prove who is calling, or be
 * on the short, reviewed list of intentionally public routes below.
 * A new route that does neither fails CI, so nobody ships an open endpoint by accident.
 */

const API_ROOT = join(process.cwd(), "app", "api");

const AUTH_MARKERS = [
  "isAdmin", "requireAdmin", "adminSession", "readAdminSession", "verifyAdmin",
  "assertAdmin", "admin-auth", "ensureAdmin", "authorizeAdmin", // admin login session
  "signOutAdminStaff", // staff session plus same-origin verification
  "readVendorSession", // supplier portal session
  "isSupplierApiKey", // supplier API key
  "verifyKredalWebhookSignature", // signed webhook
  "validSquareWebhookSignature", // signed webhook
  "readPreviewBuyerDraft", // signed buyer cookie
  "verifyCronSecret", // scheduled job, bearer secret
];

/** Public on purpose. Add a route here only after a security review, with the reason. */
const ADMIN_SIGN_IN_ROUTES = new Set([
  "app/api/admin/session/route.ts",
  "app/api/admin/staff/start/route.ts",
  "app/api/admin/staff/callback/route.ts",
]);

const PUBLIC_ROUTES: Record<string, string> = {
  "app/api/admin/staff/start/route.ts": "pinned same-origin POST starts a signed Cognito OAuth attempt",
  "app/api/admin/staff/callback/route.ts": "PKCE, signed state, nonce, MFA and staff roster are verified before creating a session",
  "app/api/admin/session/route.ts": "admin sign-in itself (rate limited and locked out in code)",
  "app/api/checkout/route.ts": "shopper checkout",
  "app/api/paypal/route.ts": "shopper payment",
  "app/api/square/route.ts": "shopper payment",
  "app/api/sandbox/v1/catalogue/products/route.ts": "developer sandbox, static example data",
  "app/api/sandbox/v1/events/order-paid/route.ts": "developer sandbox, static example data",
  "app/api/storefront/cart/price/route.ts": "shopper cart pricing",
  "app/api/storefront/checkout/connection/route.ts": "shopper payment availability",
  "app/api/storefront/checkout/square/route.ts": "shopper payment",
  "app/api/storefront/checkout/start/route.ts": "shopper checkout",
  "app/api/storefront/delivery/route.ts": "shopper delivery quote",
  "app/api/storefront/orders/route.ts": "shopper order creation",
  "app/api/storefront/products/route.ts": "public product list",
  "app/api/storefront/theme-content/route.ts": "public storefront content",
  "app/api/vendor/activate/route.ts": "supplier invite activation (token checked by the backend)",
  "app/api/vendor/logout/route.ts": "clears a cookie only",
  // Merchant and owner sign-in: preview only, pinned HTTPS origin, __Host- cookies,
  // POST origin check, switched off unless fully configured (lib/owner-auth-http.ts).
  "app/api/merchant/auth/callback/route.ts": "merchant sign-in step, reviewed 4 Dec",
  "app/api/merchant/auth/logout/route.ts": "merchant sign-out, reviewed 4 Dec",
  "app/api/merchant/auth/start/route.ts": "merchant sign-in step, reviewed 4 Dec",
  "app/api/merchant/auth/status/route.ts": "merchant sign-in status, reviewed 4 Dec",
  "app/api/owner/registration/callback/route.ts": "owner registration step, reviewed 4 Dec",
  "app/api/owner/registration/start/route.ts": "owner registration step, reviewed 4 Dec",
};

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return routeFiles(full);
    return name === "route.ts" ? [full] : [];
  });
}

const rel = (file: string) => relative(process.cwd(), file).split("\\").join("/");

test("every API route authenticates the caller or is on the reviewed public list", () => {
  const unguarded = routeFiles(API_ROOT)
    .map((file) => ({ path: rel(file), source: readFileSync(file, "utf8") }))
    .filter(({ path, source }) => !PUBLIC_ROUTES[path] && !AUTH_MARKERS.some((marker) => source.includes(marker)))
    .map(({ path }) => path);
  assert.deepEqual(unguarded, [], "These routes have no login or signature check. Add one, or review and list them in PUBLIC_ROUTES.");
});

test("the public list has no stale entries", () => {
  const existing = new Set(routeFiles(API_ROOT).map(rel));
  const stale = Object.keys(PUBLIC_ROUTES).filter((path) => !existing.has(path));
  assert.deepEqual(stale, []);
});

test("admin routes never appear on the public list except sign-in", () => {
  const publicAdmin = Object.keys(PUBLIC_ROUTES).filter((p) => p.startsWith("app/api/admin/") && !ADMIN_SIGN_IN_ROUTES.has(p));
  assert.deepEqual(publicAdmin, []);
});
