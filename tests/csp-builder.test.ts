import assert from "node:assert/strict";
import { test } from "node:test";
import { buildContentSecurityPolicy, cspHeaderName } from "../lib/security/csp";

const directive = (policy: string, name: string) =>
  policy.split("; ").find((part) => part.startsWith(name + " ")) ?? "";

test("production policy blocks plugins, framing by others, and base/form hijack", () => {
  const policy = buildContentSecurityPolicy({ nonce: "abc123" });
  assert.match(directive(policy, "object-src"), /'none'/);
  assert.equal(directive(policy, "frame-ancestors"), "frame-ancestors 'self'");
  assert.equal(directive(policy, "base-uri"), "base-uri 'self'");
  assert.equal(directive(policy, "form-action"), "form-action 'self'");
  assert.ok(policy.includes("upgrade-insecure-requests"));
});

test("production scripts never allow eval; a nonce replaces unsafe-inline", () => {
  const script = directive(buildContentSecurityPolicy({ nonce: "abc123" }), "script-src");
  assert.ok(!script.includes("unsafe-eval"));
  assert.ok(!script.includes("unsafe-inline"));
  assert.ok(script.includes("'nonce-abc123'"));
});

test("without a nonce the weaker inline fallback is explicit", () => {
  assert.ok(directive(buildContentSecurityPolicy(), "script-src").includes("'unsafe-inline'"));
});

test("development alone gets eval and websockets", () => {
  const dev = buildContentSecurityPolicy({ environment: "development" });
  assert.ok(directive(dev, "script-src").includes("'unsafe-eval'"));
  assert.ok(directive(dev, "connect-src").includes("ws:"));
  assert.ok(!dev.includes("upgrade-insecure-requests"));
  const prod = buildContentSecurityPolicy({ environment: "production" });
  assert.ok(!prod.includes("unsafe-eval") && !prod.includes("ws:"));
});

test("Square sandbox hosts appear only when asked for", () => {
  assert.ok(!buildContentSecurityPolicy().includes("squareupsandbox"));
  assert.ok(!buildContentSecurityPolicy().includes("sandbox.web.squarecdn"));
  const sandbox = buildContentSecurityPolicy({ squareSandbox: true });
  assert.ok(sandbox.includes("https://sandbox.web.squarecdn.com"));
  assert.ok(sandbox.includes("https://connect.squareupsandbox.com"));
});

test("live Square and Cognito are allowed to connect", () => {
  const connect = directive(buildContentSecurityPolicy(), "connect-src");
  assert.ok(connect.includes("https://connect.squareup.com"));
  assert.ok(connect.includes("https://cognito-idp.eu-west-2.amazonaws.com"));
});

test("unsafe image origins are dropped and the report address is added", () => {
  const policy = buildContentSecurityPolicy({
    extraImageOrigins: ["https://img.example.com", "http://insecure.example.com", "javascript:alert(1)", "https://x.com/path"],
    reportUri: "/api/csp-report",
  });
  const img = directive(policy, "img-src");
  assert.ok(img.includes("https://img.example.com"));
  assert.ok(!img.includes("insecure") && !img.includes("javascript") && !img.includes("/path"));
  assert.ok(policy.endsWith("report-uri /api/csp-report"));
});

test("header name is report-only until enforcement is chosen", () => {
  assert.equal(cspHeaderName(true), "Content-Security-Policy-Report-Only");
  assert.equal(cspHeaderName(false), "Content-Security-Policy");
});
