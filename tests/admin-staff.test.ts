import assert from "node:assert/strict";
import test from "node:test";
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from "jose";
import { NextRequest } from "next/server.js";
import {
  ADMIN_STAFF_COOKIE, adminStaffTasks, createAdminStaffAttempt, createAdminStaffSession,
  readAdminStaffAttempt, readAdminStaffConfig, readAdminStaffSession,
} from "../lib/admin-staff";
import { canUseCommerceAdmin } from "../lib/admin-auth";
import { completeAdminStaffLogin, startAdminStaffLogin } from "../lib/admin-staff-auth";

const owner = "eb96df6e-339c-47ba-b313-31e6bef216fd";
const viewer = "80cc782d-5d05-4bc9-aa29-c5a647169bc5";
const origin = "https://preview.example.test";
const env = {
  ZAYVI_ADMIN_STAFF_ENABLED: "true",
  ZAYVI_ADMIN_STAFF_ORIGIN: origin,
  ZAYVI_ADMIN_STAFF_DOMAIN: "zayvi-preview-staff",
  ZAYVI_ADMIN_STAFF_POOL_ID: "eu-west-2_Example",
  ZAYVI_ADMIN_STAFF_CLIENT_ID: "example123",
  ZAYVI_ADMIN_STAFF_SESSION_KEY: Buffer.alloc(32, 1).toString("base64url"),
  ZAYVI_ADMIN_STAFF_ACCOUNTS: JSON.stringify({ [owner]: { name: "Alex", role: "owner" }, [viewer]: { name: "Casey", role: "viewer" } }),
};
const config = readAdminStaffConfig(env)!;
const cookies = (value: string, duplicates = false) => ({
  getAll: (name: string) => name === ADMIN_STAFF_COOKIE ? (duplicates ? [{ value }, { value }] : [{ value }]) : [],
});

test("staff access uses the current roster and a short-lived session bound to its configuration", () => {
  assert.notEqual(config, null);
  const now = 100;
  const session = createAdminStaffSession(config, viewer, now + 1000, now)!;
  assert.equal(readAdminStaffSession(cookies(session.cookie), config, now)?.role, "viewer");
  assert.equal(readAdminStaffSession(cookies(session.cookie, true), config, now), null);
  assert.equal(readAdminStaffSession(cookies(session.cookie), config, now + 1000), null);
  const removed = readAdminStaffConfig({ ...env, ZAYVI_ADMIN_STAFF_ACCOUNTS: JSON.stringify({ [owner]: { name: "Alex", role: "owner" } }) })!;
  assert.equal(readAdminStaffSession(cookies(session.cookie), removed, now), null);
  assert.equal(readAdminStaffSession(cookies(session.cookie), { ...config, clientId: "other" }, now), null);
  assert.equal(readAdminStaffConfig({ ...env, ZAYVI_ADMIN_STAFF_ENABLED: "false" }), null);
  assert.equal(readAdminStaffConfig({ ...env, ZAYVI_ADMIN_STAFF_ACCOUNTS: '{"invalid": {"name":"Casey","role":"viewer"}}' }), null);
});

test("only named owners enter legacy Commerce Admin routes", t => {
  const before = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  });
  const expires = Math.floor(Date.now() / 1000) + 60;
  assert.equal(canUseCommerceAdmin(cookies(createAdminStaffSession(config, viewer, expires)!.cookie)), false);
  assert.equal(canUseCommerceAdmin(cookies(createAdminStaffSession(config, owner, expires)!.cookie)), true);
});

test("the staff queue applies role filtering and strips customer and provider details", () => {
  const data = { items: [
    { id: "return:1", type: "return", title: "Refund pending", detail: "Customer name", metadata: { refundStatus: "pending_provider", private: "x" } },
    { id: "return:2", type: "return", title: "Return pending", metadata: { refundStatus: "not_requested" } },
    { id: "candidate:1", type: "product_discovery", title: "Review product", marketCode: "NG", href: "/admin/discovery" },
  ] };
  assert.deepEqual(adminStaffTasks("finance", data), [{ id: "return:1", type: "return", title: "Refund pending", market: null }]);
  assert.deepEqual(adminStaffTasks("sourcing", data)?.map(item => item.id), ["candidate:1"]);
  assert.deepEqual(adminStaffTasks("operations", data)?.map(item => item.id), ["return:1", "return:2"]);
  assert.equal(adminStaffTasks("viewer", data)?.length, 3);
});

test("staff callback requires a matching PKCE attempt, signed identity and authenticator MFA", async t => {
  const before = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  });
  const startUrl = origin + "/api/admin/staff/start";
  assert.equal(startAdminStaffLogin(new NextRequest(startUrl, { method: "POST" })).status, 403);
  const response = startAdminStaffLogin(new NextRequest(startUrl, { method: "POST", headers: { origin } }));
  const url = new URL(response.headers.get("location")!);
  assert.equal(url.origin, "https://zayvi-preview-staff.auth.eu-west-2.amazoncognito.com");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  const attempt = response.cookies.get("__Host-zayvi_admin_attempt")!;
  assert.equal(attempt.httpOnly, true);
  assert.equal(readAdminStaffAttempt(config, attempt.value)?.state, url.searchParams.get("state"));
  const result = await completeAdminStaffLogin(new NextRequest(origin + "/api/admin/staff/callback"));
  assert.equal(result.headers.get("location"), origin + "/admin?staff=failed");
  assert.equal(result.cookies.get(ADMIN_STAFF_COOKIE), undefined);
  const short = createAdminStaffAttempt(config, { state: "a".repeat(43), nonce: "b".repeat(43), verifier: "c".repeat(43) }, 100);
  assert.equal(readAdminStaffAttempt(config, short, 700), null);

  const keys = await generateKeyPair("RS256");
  const issuer = "https://cognito-idp.eu-west-2.amazonaws.com/" + config.poolId;
  const jwk = { ...await exportJWK(keys.publicKey), kid: "staff-test", alg: "RS256", use: "sig" };
  const now = Math.floor(Date.now() / 1000);
  const sign = (claims: JWTPayload) => new SignJWT({
    iss: issuer, iat: now, exp: now + 120, auth_time: now, origin_jti: "session", ...claims,
  }).setProtectedHeader({ alg: "RS256", kid: jwk.kid }).sign(keys.privateKey);
  const callback = new URL(origin + "/api/admin/staff/callback");
  callback.search = new URLSearchParams({ code: "test-code", state: url.searchParams.get("state")! }).toString();
  const request = () => new NextRequest(callback, { headers: { cookie: attempt.name + "=" + attempt.value } });
  const nonce = url.searchParams.get("nonce");
  const loggedIn = readAdminStaffAttempt(config, attempt.value)!;
  let subject = viewer;
  let hasMfa = false;
  t.mock.method(globalThis, "fetch", async (address: URL | string, options?: RequestInit) => {
    if (String(address) === issuer + "/.well-known/jwks.json") return Response.json({ keys: [jwk] });
    assert.equal(String(address), url.origin + "/oauth2/token");
    assert.equal((options?.body as URLSearchParams).get("code_verifier"), loggedIn.verifier);
    const auth = hasMfa ? { acr: "urn:cognito:loa:4", amr: ["pwd", "otp", "mfa"] } : {};
    const [access_token, id_token] = await Promise.all([
      sign({ ...auth, sub: subject, jti: "access", token_use: "access", username: "staff", scope: "openid", client_id: config.clientId }),
      sign({ ...auth, sub: subject, jti: "identity", token_use: "id", nonce, aud: config.clientId }),
    ]);
    return Response.json({ access_token, id_token });
  });

  const denied = await completeAdminStaffLogin(request());
  assert.equal(denied.headers.get("location"), origin + "/admin?staff=failed");
  assert.equal(denied.cookies.get(ADMIN_STAFF_COOKIE), undefined);

  hasMfa = true;
  const staffSession = await completeAdminStaffLogin(request());
  assert.equal(staffSession.headers.get("location"), origin + "/admin/staff");
  assert.equal(readAdminStaffSession(cookies(staffSession.cookies.get(ADMIN_STAFF_COOKIE)!.value), config)?.subject, viewer);

  subject = owner;
  const ownerSession = await completeAdminStaffLogin(request());
  assert.equal(ownerSession.headers.get("location"), origin + "/admin/dashboard");
  assert.equal(readAdminStaffSession(cookies(ownerSession.cookies.get(ADMIN_STAFF_COOKIE)!.value), config)?.role, "owner");
});
