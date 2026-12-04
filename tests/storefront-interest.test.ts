import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { parseStorefrontInterest, interestPerMarketLimit } from "../lib/storefront-interest.js";

const good = { email: "Shopper@Example.com ", market: "gb", consent: true, website: "" };

test("a valid sign-up is cleaned to lower case and a known market", () => {
  assert.deepEqual(parseStorefrontInterest(good), { email: "shopper@example.com", market: "GB" });
  assert.deepEqual(parseStorefrontInterest({ ...good, market: "NG" }), { email: "shopper@example.com", market: "NG" });
});

test("consent is required and must be exactly true", () => {
  for (const consent of [false, "true", 1, undefined, null]) {
    assert.equal(parseStorefrontInterest({ ...good, consent }), null);
  }
});

test("bad emails, unknown markets, bots and non-objects are refused", () => {
  for (const email of ["", "no-at-sign", "a@b", "a b@c.com", "x@y..com".replace("..", ".") + "\n@z", "a".repeat(161) + "@example.com", 42]) {
    assert.equal(parseStorefrontInterest({ ...good, email }), null, String(email));
  }
  for (const market of ["US", "", "G", undefined, 7]) assert.equal(parseStorefrontInterest({ ...good, market }), null);
  assert.equal(parseStorefrontInterest({ ...good, website: "http://spam.example" }), null);
  for (const value of [null, undefined, "x", 5, [], [good]]) assert.equal(parseStorefrontInterest(value), null);
});

test("the per-market cap is a sane number", () => {
  assert.ok(Number.isInteger(interestPerMarketLimit) && interestPerMarketLimit >= 100 && interestPerMarketLimit <= 100000);
});

test("the public route is closed in production, same-origin, validates, and forwards only clean fields", () => {
  const source = readFileSync("app/api/storefront/interest/route.ts", "utf8");
  assert.match(source, /VERCEL_ENV === "production"/);
  assert.match(source, /origin !== request\.nextUrl\.origin/);
  assert.match(source, /parseStorefrontInterest\(body\)/);
  assert.match(source, /body: \{ email: parsed\.email, market: parsed\.market, consent: true \}/);
});

test("the admin list requires an admin session", () => {
  const source = readFileSync("app/api/admin/storefront-interest/route.ts", "utf8");
  assert.match(source, /hasAdminSession\(request\)/);
  assert.match(source, /format\.?\)? === "csv"|get\("format"\) === "csv"/);
});

test("the migration is tenant isolated, append only and the Lambda requires it", () => {
  const sql = readFileSync("database/migrations/0034_storefront_interest.sql", "utf8");
  assert.match(sql, /FORCE ROW LEVEL SECURITY/);
  assert.match(sql, /GRANT SELECT, INSERT ON commerce_storefront_interest TO zayvi_app/);
  assert.doesNotMatch(sql, /GRANT[^;]*(UPDATE|DELETE)/);
  const lambda = readFileSync("infra/lambda/index.js", "utf8");
  assert.match(lambda, /endsWith\("\/storefront-interest"\)\) \{\s*return \[interestMigration\]/);
});
