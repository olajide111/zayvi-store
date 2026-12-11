import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { NextRequest } from "next/server.js";
import { ADMIN_COOKIE, createAdminSession } from "../lib/admin-auth";
import {
  HAMMY_REVIEW_COOKIE,
  HAMMY_REVIEW_SESSION_SECONDS,
  createHammyReviewSession,
  hammyReviewCodeMatches,
  isHammyReviewAsset,
  isHammyReviewHost,
  isHammyReviewSessionValid,
} from "../lib/hammy-review-access";
import { proxy } from "../proxy";

const HOST = "hammy.preview.zayvi.store";
const CODE = "review-code-123";
const env = { HAMMY_REVIEW_ACCESS_CODE: CODE };

function withEnv<T>(values: Record<string, string | undefined>, run: () => T): T {
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(values)) { saved[key] = process.env[key]; if (values[key] === undefined) delete process.env[key]; else process.env[key] = values[key]; }
  try { return run(); } finally { for (const key of Object.keys(saved)) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; } }
}
const req = (path: string, init: { host?: string; method?: string; cookie?: string } = {}) =>
  new NextRequest(`https://${init.host ?? HOST}${path}`, { method: init.method ?? "GET", headers: { host: init.host ?? HOST, ...(init.cookie ? { cookie: init.cookie } : {}) } });
const rewrittenTo = (response: Response) => response.headers.get("x-middleware-rewrite");

test("only the exact review hostname matches, and look-alikes never do", () => {
  assert.equal(isHammyReviewHost(HOST), true);
  assert.equal(isHammyReviewHost("HAMMY.preview.zayvi.store:443"), true);
  assert.equal(isHammyReviewHost("hammy.preview.zayvi.store.evil.com"), false);
  assert.equal(isHammyReviewHost("evil-hammy.preview.zayvi.store"), false);
  assert.equal(isHammyReviewHost("preview.zayvi.store"), false);
  assert.equal(isHammyReviewHost(null), false);
});

test("the access code is compared exactly, and a missing or short code refuses everyone", () => {
  assert.equal(hammyReviewCodeMatches(CODE, CODE), true);
  assert.equal(hammyReviewCodeMatches(` ${CODE} `, CODE), true);
  assert.equal(hammyReviewCodeMatches("review-code-124", CODE), false);
  assert.equal(createHammyReviewSession({}), null);
  assert.equal(createHammyReviewSession({ HAMMY_REVIEW_ACCESS_CODE: "abc" }), null);
  assert.equal(isHammyReviewSessionValid("1999999999.aa", {}), false);
});

test("review cookies expire, reject tampering and stop working when the code changes", () => {
  const now = 1_800_000_000_000;
  const cookie = createHammyReviewSession(env, now)!;
  assert.equal(isHammyReviewSessionValid(cookie, env, now + 1000), true);
  assert.equal(isHammyReviewSessionValid(cookie, env, now + (HAMMY_REVIEW_SESSION_SECONDS + 1) * 1000), false);
  const [expires, sig] = cookie.split(".");
  assert.equal(isHammyReviewSessionValid(`${Number(expires) + 99999}.${sig}`, env, now), false);
  assert.equal(isHammyReviewSessionValid(`${expires}.${"0".repeat(64)}`, env, now), false);
  assert.equal(isHammyReviewSessionValid(`${cookie}.x`, env, now), false);
  assert.equal(isHammyReviewSessionValid(cookie, { HAMMY_REVIEW_ACCESS_CODE: "another-code-9" }, now + 1000), false);
  assert.equal(isHammyReviewSessionValid(undefined, env, now), false);
});

test("review hostname: signed-out visitors get the access screen, never the shop", () => {
  withEnv(env, () => {
    const response = proxy(req("/"));
    assert.equal(response.status, 303);
    assert.equal(new URL(response.headers.get("location")!).pathname, "/gate");
    assert.match(response.headers.get("x-robots-tag")!, /noindex/);
    assert.equal(proxy(req("/admin/pilots/hammy/preview?department=Men")).status, 404);
    assert.match(rewrittenTo(proxy(req("/gate")))!, /\/hammy-review\/gate$/);
    assert.equal(proxy(req("/hammy-prints/hammy-print-build-slowly-tee.webp")).status, 401);
  });
});

test("review hostname: a signed-in reviewer sees only the shop and shop images", () => {
  withEnv(env, () => {
    const cookie = `${HAMMY_REVIEW_COOKIE}=${createHammyReviewSession()}`;
    for (const path of ["/", "/?view=collection&department=Men", "/?view=product&product=hammy-demo-tee"]) {
      const response = proxy(req(path, { cookie }));
      assert.match(rewrittenTo(response)!, /\/hammy-review(\?|$)/, path);
      assert.match(response.headers.get("x-robots-tag")!, /noindex/);
      assert.match(response.headers.get("cache-control")!, /no-store/);
    }
    assert.match(rewrittenTo(proxy(req("/?department=Men", { cookie })))!, /department=Men/);
    assert.equal(rewrittenTo(proxy(req("/hammy-prints/hammy-print-build-slowly-tee.webp", { cookie }))), null);
    assert.equal(proxy(req("/hammy-prints/hammy-print-build-slowly-tee.webp", { cookie })).status, 200);
  });
});

test("review hostname: admin, API, orders, payments and checkout are blocked even for a signed-in admin and reviewer", () => {
  withEnv({ ...env, ZAYVI_ADMIN_PASSWORD: "test-admin-password", ZAYVI_UPLOAD_SECRET: "test-signing-key" }, () => {
    const admin = createAdminSession();
    const cookie = `${HAMMY_REVIEW_COOKIE}=${createHammyReviewSession()}${admin ? `; ${ADMIN_COOKIE}=${admin}` : ""}`;
    for (const path of ["/admin", "/admin/orders", "/admin/printful", "/admin/pilots/hammy", "/admin/pilots/hammy/integrations", "/admin/pilots/hammy/preview?department=Women", "/api/admin/session", "/api/admin/printful/create-draft",
      "/api/checkout", "/checkout", "/orders", "/payments", "/cart", "/hammy-review", "/hammy-review/gate", "/_hammy", "/robots.txt/../admin"]) {
      const response = proxy(req(path, { cookie }));
      assert.equal(response.status, 404, path);
      assert.equal(rewrittenTo(response), null, path);
    }
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
      assert.equal(proxy(req("/", { method, cookie })).status, 404, method);
      assert.equal(proxy(req("/robots.txt", { method, cookie })).status, 404, method);
      assert.equal(proxy(req("/admin/pilots/hammy/preview", { method, cookie })).status, 404, method);
    }
    assert.match(rewrittenTo(proxy(req("/access", { method: "POST" })))!, /\/hammy-review\/access$/);
    assert.equal(proxy(req("/access", { method: "GET" })).status, 404);
  });
});

test("other hostnames: the review pages are not reachable, and admin protection is unchanged", () => {
  withEnv(env, () => {
    for (const path of ["/hammy-review", "/hammy-review/gate", "/hammy-review/access"]) {
      assert.equal(proxy(req(path, { host: "preview.zayvi.store" })).status, 404, path);
      assert.equal(proxy(req(path, { host: "zayvi.store" })).status, 404, path);
    }
    const signedOut = proxy(req("/admin/orders", { host: "preview.zayvi.store" }));
    assert.equal(signedOut.status, 303);
    assert.equal(new URL(signedOut.headers.get("location")!).pathname, "/admin");
    assert.equal(proxy(req("/admin/pilots/default/preview", { host: "preview.zayvi.store" })).status, 200);
    assert.equal(proxy(req("/products", { host: "zayvi.store" })).status, 200);
  });
});

test("shop images are the only assets the review hostname serves", () => {
  assert.equal(isHammyReviewAsset("/hammy-prints/x.webp"), true);
  assert.equal(isHammyReviewAsset("/demo-photos/denim.webp"), true);
  assert.equal(isHammyReviewAsset("/admin/x"), false);
  assert.equal(isHammyReviewAsset("/api/anything"), false);
});

test("source guards: the access route never reads secrets from the page and the code is not in the repo", () => {
  const route = readFileSync("app/hammy-review/access/route.ts", "utf8");
  assert.match(route, /isHammyReviewHost/);
  assert.match(route, /attemptAdminLogin/);
  assert.doesNotMatch(route, /console\.log/);
  const layout = readFileSync("app/hammy-review/layout.tsx", "utf8");
  assert.match(layout, /index: false/);
  assert.doesNotMatch(readFileSync("lib/hammy-review-access.ts", "utf8"), /ACCESS_CODE\s*=\s*["']/);
});
