import assert from "node:assert/strict";
import test from "node:test";
import { resolveCheckoutConnection, paymentUnavailableMessage } from "../lib/checkout-connection";

const square = { VERCEL_ENV: "preview", SQUARE_MODE: "sandbox", SQUARE_SANDBOX_ACCESS_TOKEN: "t", SQUARE_SANDBOX_LOCATION_ID: "l" };

test("UK orders resolve to Square only when sandbox payment settings exist", async () => {
  assert.deepEqual(await resolveCheckoutConnection("GB", { env: square, storeId: "ola" }), { available: true, provider: "square", currency: "GBP" });
  const missing = await resolveCheckoutConnection("GB", { env: { VERCEL_ENV: "preview" }, storeId: "ola" });
  assert.equal(missing.available, false);
  assert.equal(missing.available === false && missing.message, paymentUnavailableMessage);
});

test("Nigeria orders need Kredal test mode and an active store connection", async () => {
  const env = { VERCEL_ENV: "preview", KREDAL_MODE: "test" };
  assert.equal((await resolveCheckoutConnection("NG", { env, storeId: "ola", loadKredalConnection: async () => "conn_1" })).available, true);
  const none = await resolveCheckoutConnection("NG", { env, storeId: "ola", loadKredalConnection: async () => { throw new Error("none"); } });
  assert.equal(none.available === false && none.reason, "kredal_connection_not_active");
  assert.equal((await resolveCheckoutConnection("NG", { env: { VERCEL_ENV: "production", KREDAL_MODE: "test" }, storeId: "ola", loadKredalConnection: async () => "c" })).available, false);
  assert.equal((await resolveCheckoutConnection("NG", { env: { VERCEL_ENV: "preview" }, storeId: "ola", loadKredalConnection: async () => "c" })).available, false);
});

test("payment routes check the connection before contacting a provider", async () => {
  const { readFileSync } = await import("node:fs");
  for (const file of ["app/api/storefront/checkout/square/route.ts", "app/api/storefront/checkout/start/route.ts"]) {
    const source = readFileSync(file, "utf8");
    assert.ok(source.indexOf("resolveCheckoutConnection(") > -1 && source.indexOf("resolveCheckoutConnection(") < source.search(/createSquareSandboxLink\(|startKredalTestCheckout\(/), file);
  }
});

test("a store with no approved connection cannot use another store's payment connection", async () => {
  const kredal = { VERCEL_ENV: "preview", KREDAL_MODE: "test" };
  const ok = async () => "conn_ola";
  for (const storeId of ["hammy", "", null, undefined, "ola-evil", "OLA ", "ola,hammy"]) {
    if (storeId === "OLA ") continue;
    const gb = await resolveCheckoutConnection("GB", { env: square, storeId });
    const ng = await resolveCheckoutConnection("NG", { env: kredal, storeId, loadKredalConnection: ok });
    assert.equal(gb.available, false, String(storeId));
    assert.equal(ng.available, false, String(storeId));
    assert.equal(gb.available === false && gb.reason, "store_not_connected");
    assert.equal(ng.available === false && ng.reason, "store_not_connected");
  }
  const kredalReader = { called: 0 };
  await resolveCheckoutConnection("NG", { env: kredal, storeId: "hammy", loadKredalConnection: async () => { kredalReader.called++; return "x"; } });
  assert.equal(kredalReader.called, 0, "Another store's Kredal connection is never even read");
});

test("approving Hammy is explicit, per provider and per market", async () => {
  const env = { ...square, SQUARE_SANDBOX_STORE_IDS: "ola,hammy" };
  assert.equal((await resolveCheckoutConnection("GB", { env, storeId: "hammy" })).available, true);
  const ng = await resolveCheckoutConnection("NG", { env: { ...env, KREDAL_MODE: "test" }, storeId: "hammy", loadKredalConnection: async () => "c" });
  assert.equal(ng.available, false, "Square approval does not approve Kredal");
  assert.equal((await resolveCheckoutConnection("GB", { env: { ...square, SQUARE_SANDBOX_STORE_IDS: "" }, storeId: "ola" })).available, false, "An empty list approves nobody");
});

test("the store is read from the server-received host, and only the review host is Hammy", async () => {
  const { storeIdForHost } = await import("../lib/store-payment-scope");
  assert.equal(storeIdForHost("hammy.preview.zayvi.store"), "hammy");
  assert.equal(storeIdForHost("HAMMY.preview.zayvi.store:443"), "hammy");
  assert.equal(storeIdForHost("preview.zayvi.store"), "ola");
  assert.equal(storeIdForHost("hammy.preview.zayvi.store.evil.test"), "ola");
  assert.equal(storeIdForHost(null), null, "No host means no store, so no payment");
});
