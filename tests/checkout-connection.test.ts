import assert from "node:assert/strict";
import test from "node:test";
import { resolveCheckoutConnection, paymentUnavailableMessage } from "../lib/checkout-connection";

const square = { VERCEL_ENV: "preview", SQUARE_MODE: "sandbox", SQUARE_SANDBOX_ACCESS_TOKEN: "t", SQUARE_SANDBOX_LOCATION_ID: "l" };

test("UK orders resolve to Square only when sandbox payment settings exist", async () => {
  assert.deepEqual(await resolveCheckoutConnection("GB", { env: square }), { available: true, provider: "square", currency: "GBP" });
  const missing = await resolveCheckoutConnection("GB", { env: { VERCEL_ENV: "preview" } });
  assert.equal(missing.available, false);
  assert.equal(missing.available === false && missing.message, paymentUnavailableMessage);
});

test("Nigeria orders need Kredal test mode and an active store connection", async () => {
  const env = { VERCEL_ENV: "preview", KREDAL_MODE: "test" };
  assert.equal((await resolveCheckoutConnection("NG", { env, loadKredalConnection: async () => "conn_1" })).available, true);
  const none = await resolveCheckoutConnection("NG", { env, loadKredalConnection: async () => { throw new Error("none"); } });
  assert.equal(none.available === false && none.reason, "kredal_connection_not_active");
  assert.equal((await resolveCheckoutConnection("NG", { env: { VERCEL_ENV: "production", KREDAL_MODE: "test" }, loadKredalConnection: async () => "c" })).available, false);
  assert.equal((await resolveCheckoutConnection("NG", { env: { VERCEL_ENV: "preview" }, loadKredalConnection: async () => "c" })).available, false);
});

test("payment routes check the connection before contacting a provider", async () => {
  const { readFileSync } = await import("node:fs");
  for (const file of ["app/api/storefront/checkout/square/route.ts", "app/api/storefront/checkout/start/route.ts"]) {
    const source = readFileSync(file, "utf8");
    assert.ok(source.indexOf("resolveCheckoutConnection(") > -1 && source.indexOf("resolveCheckoutConnection(") < source.search(/createSquareSandboxLink\(|startKredalTestCheckout\(/), file);
  }
});
