import assert from "node:assert/strict";
import { test } from "node:test";
import { createAdminSession, isAdminSessionCookieValid } from "../lib/admin-auth";
import {
  ADMIN_LOGIN_LIMITS,
  adminClientKey,
  adminPasswordMatches,
  attemptAdminLogin,
  createMemoryAdminLoginLimiter,
  identifyAdminClient,
} from "../lib/admin-login-guard";
import { adminSignInDestination, adminSignInErrorMessage, adminTooManyAttemptsMessage } from "../lib/admin-sign-in";

const PASSWORD = "correct horse battery staple";
const vercel = { VERCEL: "1" };
const request = (address: string, extra: Record<string, string> = {}) =>
  new Request("https://zayvi.store/api/admin/session", { method: "POST", headers: { "x-vercel-forwarded-for": address, ...extra } });

function harness(limits = ADMIN_LOGIN_LIMITS) {
  let clock = 1_700_000_000_000;
  const sleeps: number[] = [];
  const deps = {
    limiter: createMemoryAdminLoginLimiter(limits),
    now: () => clock,
    sleep: async (ms: number) => { sleeps.push(ms); },
    env: vercel,
    limits,
  };
  return {
    deps,
    sleeps,
    advance: (ms: number) => { clock += ms; },
    attempt: (address: string, password: string) => attemptAdminLogin(request(address), password, PASSWORD, deps),
  };
}

test("wrong, empty, prefix and longer passwords never succeed", async () => {
  const h = harness();
  for (const guess of ["", "correct", PASSWORD + " ", PASSWORD.toUpperCase(), "x".repeat(PASSWORD.length)]) {
    assert.notEqual((await h.attempt("192.0.2.1", guess)).status, "ok");
    h.advance(ADMIN_LOGIN_LIMITS.memoryMs + ADMIN_LOGIN_LIMITS.maxLockoutMs);
  }
  assert.equal(adminPasswordMatches("", ""), false, "an empty configured password never matches");
});

test("comparison uses fixed-length digests and never short-circuits on length", () => {
  const calls: [number, number][] = [];
  const spy = (a: Buffer, b: Buffer) => { calls.push([a.length, b.length]); return a.equals(b); };
  assert.equal(adminPasswordMatches("a", PASSWORD, spy), false);
  assert.equal(adminPasswordMatches("b".repeat(500), PASSWORD, spy), false);
  assert.equal(adminPasswordMatches(PASSWORD, PASSWORD, spy), true);
  assert.deepEqual(calls, [[32, 32], [32, 32], [32, 32]], "constant-time compare always runs on 32-byte digests");
});

test("locks a client out after 5 failures with Retry-After, and backs off exponentially", async () => {
  const h = harness();
  for (let i = 1; i < ADMIN_LOGIN_LIMITS.maxFailures; i += 1) {
    assert.deepEqual(await h.attempt("192.0.2.10", "wrong"), { status: "invalid" });
  }
  const fifth = await h.attempt("192.0.2.10", "wrong");
  assert.equal(fifth.status, "locked");
  assert.equal(fifth.status === "locked" && fifth.retryAfterSeconds, 15 * 60);

  const locked = await h.attempt("192.0.2.10", PASSWORD);
  assert.equal(locked.status, "locked", "even the right password waits out the lockout");
  assert.equal(h.sleeps.length, 5, "only failed attempts are delayed");
  assert.ok(h.sleeps.every((ms) => ms === ADMIN_LOGIN_LIMITS.failureDelayMs));

  h.advance(15 * 60 * 1000);
  for (let i = 0; i < ADMIN_LOGIN_LIMITS.maxFailures - 1; i += 1) await h.attempt("192.0.2.10", "wrong");
  const second = await h.attempt("192.0.2.10", "wrong");
  assert.equal(second.status === "locked" && second.retryAfterSeconds, 30 * 60, "second lockout doubles");

  h.advance(30 * 60 * 1000 - 1000);
  const remaining = await h.attempt("192.0.2.10", PASSWORD);
  assert.equal(remaining.status === "locked" && remaining.retryAfterSeconds, 1);
});

test("success still works, is not delayed, and resets only that client's key", async () => {
  const h = harness();
  for (let i = 0; i < 4; i += 1) {
    await h.attempt("192.0.2.20", "wrong");
    await h.attempt("192.0.2.21", "wrong");
  }
  const sleepsBefore = h.sleeps.length;
  assert.deepEqual(await h.attempt("192.0.2.20", PASSWORD), { status: "ok" });
  assert.equal(h.sleeps.length, sleepsBefore, "success is not slowed");
  assert.deepEqual(await h.attempt("192.0.2.20", "wrong"), { status: "invalid" }, "reset key starts again");
  assert.equal((await h.attempt("192.0.2.21", "wrong")).status, "locked", "other key keeps its count");
});

test("failure window expires without a lockout", async () => {
  const h = harness();
  for (let i = 0; i < 4; i += 1) await h.attempt("192.0.2.30", "wrong");
  h.advance(ADMIN_LOGIN_LIMITS.windowMs);
  for (let i = 0; i < 4; i += 1) assert.deepEqual(await h.attempt("192.0.2.30", "wrong"), { status: "invalid" });
});

test("a global ceiling stops distributed guessing across many addresses", async () => {
  const h = harness({ ...ADMIN_LOGIN_LIMITS, globalMaxFailures: 10 });
  for (let i = 0; i < 10; i += 1) await h.attempt(`198.51.100.${i}`, "wrong");
  const next = await h.attempt("198.51.100.200", "wrong");
  assert.equal(next.status, "locked");
  h.advance(ADMIN_LOGIN_LIMITS.windowMs);
  assert.deepEqual(await h.attempt("198.51.100.201", PASSWORD), { status: "ok" });
});

test("tracked clients are bounded in memory", () => {
  const limiter = createMemoryAdminLoginLimiter({ ...ADMIN_LOGIN_LIMITS, maxTrackedClients: 3, globalMaxFailures: 1e9 });
  for (let i = 0; i < 5; i += 1) for (let j = 0; j < 5; j += 1) limiter.recordFailure(`k${i}`, 1000);
  assert.equal(limiter.check("k0", 1001).allowed, true, "oldest entry was evicted");
  assert.equal(limiter.check("k4", 1001).allowed, false);
});

test("client identity trusts only Vercel's ingress header on Vercel", () => {
  const spoof = { "x-forwarded-for": "203.0.113.9", "x-real-ip": "203.0.113.10" };
  assert.equal(identifyAdminClient(request("192.0.2.40", spoof), vercel), "192.0.2.40");
  assert.equal(identifyAdminClient(request("2001:0DB8::1"), vercel), "2001:db8::1");
  assert.equal(identifyAdminClient(new Request("https://zayvi.store", { headers: spoof }), vercel), "untrusted-connection");
  assert.equal(identifyAdminClient(request("192.0.2.40, 192.0.2.41"), vercel), "untrusted-connection");
  assert.equal(identifyAdminClient(request("192.0.2.40"), {}), "untrusted-connection", "off Vercel the header is ignored");
  const key = adminClientKey("192.0.2.40");
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.equal(key, adminClientKey("192.0.2.40"));
  assert.notEqual(key, adminClientKey("192.0.2.41"));
});

test("spoofed x-forwarded-for cannot escape a lockout", async () => {
  const h = harness();
  for (let i = 0; i < 5; i += 1) {
    await attemptAdminLogin(request("192.0.2.50", { "x-forwarded-for": `203.0.113.${i}` }), "wrong", PASSWORD, h.deps);
  }
  const blocked = await attemptAdminLogin(request("192.0.2.50", { "x-forwarded-for": "203.0.113.99" }), PASSWORD, PASSWORD, h.deps);
  assert.equal(blocked.status, "locked");
});

test("next only resolves to allow-listed internal admin paths", () => {
  assert.equal(adminSignInDestination(undefined), "/admin/dashboard");
  assert.equal(adminSignInDestination("dashboard"), "/admin/dashboard");
  assert.equal(adminSignInDestination("setup"), "/admin/get-started");
  assert.equal(adminSignInDestination("product-images"), "/admin/product-images");
  assert.equal(adminSignInDestination("payments"), "/admin/payments");
  assert.equal(adminSignInDestination("payments", "0F8FAD5B-D9CB-469F-A165-70867728950E"),
    "/admin/payments?kredal_return=1&order_id=0f8fad5b-d9cb-469f-a165-70867728950e");
  assert.equal(adminSignInDestination("payments", "https://evil.example"), "/admin/payments");
  for (const hostile of ["https://evil.example", "//evil.example", "/\\evil.example", "/admin/../../x", "javascript:alert(1)",
    "constructor", "__proto__", "toString", ["setup"], "/admin/settings", "%2F%2Fevil.example"]) {
    assert.equal(adminSignInDestination(hostile), "/admin/dashboard", String(hostile));
  }
});

test("login form shows a friendly 429 message using Retry-After", () => {
  assert.equal(adminSignInErrorMessage(429, "900", "ignored"), "Too many attempts. Try again in 15 minutes.");
  assert.equal(adminSignInErrorMessage(429, "30"), "Too many attempts. Try again in 1 minute.");
  assert.equal(adminSignInErrorMessage(429, null), "Too many attempts. Try again in 1 minute.");
  assert.equal(adminSignInErrorMessage(401, null, "Incorrect password."), "Incorrect password.");
  assert.equal(adminSignInErrorMessage(500, null), "Unable to sign in. Try again.");
  assert.equal(adminTooManyAttemptsMessage(3601), "Too many attempts. Try again in 61 minutes.");
});

test("session epoch: unset keeps sessions valid; setting or changing it signs everyone out", () => {
  const saved = { p: process.env.ZAYVI_ADMIN_PASSWORD, s: process.env.ZAYVI_UPLOAD_SECRET, e: process.env.ZAYVI_ADMIN_SESSION_EPOCH };
  const restore = (key: string, value: string | undefined) => { if (value === undefined) delete process.env[key]; else process.env[key] = value; };
  try {
    process.env.ZAYVI_ADMIN_PASSWORD = "test-admin-password";
    process.env.ZAYVI_UPLOAD_SECRET = "test-signing-key";
    delete process.env.ZAYVI_ADMIN_SESSION_EPOCH;
    const legacy = createAdminSession();
    assert.ok(legacy);
    process.env.ZAYVI_ADMIN_SESSION_EPOCH = "";
    assert.equal(isAdminSessionCookieValid(legacy), true, "empty epoch behaves as unset");
    delete process.env.ZAYVI_ADMIN_SESSION_EPOCH;
    assert.equal(isAdminSessionCookieValid(legacy), true, "no change when unset");

    process.env.ZAYVI_ADMIN_SESSION_EPOCH = "2026-12-a";
    assert.equal(isAdminSessionCookieValid(legacy), false, "setting the epoch invalidates older sessions");
    const current = createAdminSession();
    assert.equal(isAdminSessionCookieValid(current ?? undefined), true);
    process.env.ZAYVI_ADMIN_SESSION_EPOCH = "2026-12-b";
    assert.equal(isAdminSessionCookieValid(current ?? undefined), false, "rotating the epoch invalidates all sessions");
  } finally {
    restore("ZAYVI_ADMIN_PASSWORD", saved.p);
    restore("ZAYVI_UPLOAD_SECRET", saved.s);
    restore("ZAYVI_ADMIN_SESSION_EPOCH", saved.e);
  }
});
