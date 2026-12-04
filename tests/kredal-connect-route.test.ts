import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { NextRequest } from "next/server";
import { DELETE, POST as connect } from "../app/api/admin/kredal/connection/route";
import { POST as complete } from "../app/api/admin/kredal/connection/return/route";
import { ADMIN_COOKIE, createAdminSession } from "../lib/admin-auth";
import { proxy } from "../proxy";

const origin = "https://preview.zayvi.store";
const connectionPath = "/api/admin/kredal/connection";
const completePath = connectionPath + "/return";

function session(context: TestContext) {
  context.mock.method(console, "error", () => assert.fail("The request reached a downstream failure"));
  const settings = {
    ZAYVI_UPLOAD_SECRET: "test-upload-secret",
    ZAYVI_ADMIN_PASSWORD: "test-admin-password",
    KREDAL_CONNECT_RETURN_ORIGIN: origin,
    KREDAL_MODE: "test",
    VERCEL_ENV: "preview",
  };
  for (const [key, value] of Object.entries(settings)) {
    const before = process.env[key];
    process.env[key] = value;
    context.after(() => {
      if (before === undefined) delete process.env[key];
      else process.env[key] = before;
    });
  }
  const token = createAdminSession();
  assert.ok(token);
  return `${ADMIN_COOKIE}=${token}`;
}

test("Kredal connection mutations reject a missing or foreign Origin before reading the store", async context => {
  const cookie = session(context);
  for (const headers of [new Headers({ cookie }), new Headers({ cookie, origin: "https://other.example" })]) {
    const started = await connect(new NextRequest(origin + connectionPath, { method: "POST", headers }));
    const revoked = await DELETE(new NextRequest(origin + connectionPath, { method: "DELETE", headers }));
    assert.equal(started.status, 403);
    assert.equal(revoked.status, 403);
  }
});

test("Kredal return requires an admin session, a same-origin request and one state", async context => {
  const cookie = session(context);
  const callback = (body: string, headers: Record<string, string>) =>
    complete(new NextRequest(origin + completePath, { method: "POST", headers, body }));

  for (const response of [
    await callback("status=approved&state=example", { origin }),
    await callback("status=approved&state=example", { cookie, origin: "https://other.example" }),
    await callback("status=approved&state=one&state=two", { cookie, origin }),
  ]) {
    assert.deepEqual(await response.json(), { result: "unconfirmed" });
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  }
});

test("admin proxy only bypasses authentication for the exact Kredal return shell", () => {
  const path = "/admin/payments/kredal/return";
  const shell = proxy(new NextRequest(origin + path + "?status=approved&state=example"));
  assert.equal(shell.headers.get("x-middleware-next"), "1");
  assert.equal(shell.headers.get("cache-control"), "private, no-store");
  assert.equal(shell.headers.get("referrer-policy"), "no-referrer");
  for (const protectedPath of ["/admin/payments", path + "/nested"]) {
    const response = proxy(new NextRequest(origin + protectedPath));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), origin + "/admin");
  }
});
