import test from "node:test";
import assert from "node:assert/strict";
import { MAX_RATE_AGE_DAYS, parseCjSchedule, verifyCronSecret } from "../lib/discovery/cj-schedule";

const now = new Date("2026-12-05T05:17:00Z");
const SUPPLIER = "0b6f2f0e-6a52-4f55-9a53-6a3a6f1d0c11";
const base = { keyword: "water bottle", market: "GB", usdRate: 0.79, rateDate: "2026-12-05", supplierId: SUPPLIER };
const parse = (value: unknown) => parseCjSchedule(JSON.stringify(value), now);
const without = (key: string) => Object.fromEntries(Object.entries(base).filter(([k]) => k !== key));

test("no schedule, bad JSON or a non-object are refused with a plain message", () => {
  assert.equal(parseCjSchedule(undefined, now).ok, false);
  assert.equal(parseCjSchedule("{nope", now).ok, false);
  assert.equal(parseCjSchedule("[1]", now).ok, false);
});

test("by default the run only looks: one preview request, nothing applied", () => {
  const result = parse(base);
  assert.ok(result.ok);
  assert.equal(result.value.apply, false);
  assert.equal(result.value.requests.length, 1);
  assert.equal(result.value.requests[0].mode, "preview");
});

test("apply true sends to the review queue, one request per page, capped at 3 pages", () => {
  const result = parse({ ...base, apply: true, pages: 3 });
  assert.ok(result.ok);
  assert.deepEqual(result.value.requests.map((r) => [r.mode, r.page]), [["import", 1], ["import", 2], ["import", 3]]);
  assert.equal(parse({ ...base, pages: 4 }).ok, false);
  assert.equal(parse({ ...base, pages: 0 }).ok, false);
});

test("apply needs a verified supplier id; a look-only run does not", () => {
  assert.equal(parse({ ...without("supplierId"), apply: true }).ok, false);
  assert.equal(parse(without("supplierId")).ok, true);
});

test("a missing, old or future exchange-rate date is refused", () => {
  assert.equal(parse(without("rateDate")).ok, false);
  assert.equal(parse({ ...base, rateDate: "05/12/2026" }).ok, false);
  const old = new Date(now.getTime() - (MAX_RATE_AGE_DAYS + 1) * 86400000).toISOString().slice(0, 10);
  assert.equal(parse({ ...base, rateDate: old }).ok, false);
  const fresh = new Date(now.getTime() - (MAX_RATE_AGE_DAYS - 1) * 86400000).toISOString().slice(0, 10);
  assert.equal(parse({ ...base, rateDate: fresh }).ok, true);
  assert.equal(parse({ ...base, rateDate: "2026-12-20" }).ok, false);
});

test("a bad rate or market is refused using the same checks as the admin screen", () => {
  assert.equal(parse({ ...base, usdRate: 0 }).ok, false);
  assert.equal(parse({ ...base, market: "US" }).ok, false);
});

test("the cron secret check needs the exact bearer value and never matches an empty secret", () => {
  assert.equal(verifyCronSecret("Bearer s3cret", "s3cret"), true);
  assert.equal(verifyCronSecret("Bearer s3cret ", "s3cret"), false);
  assert.equal(verifyCronSecret("s3cret", "s3cret"), false);
  assert.equal(verifyCronSecret("Bearer ", ""), false);
  assert.equal(verifyCronSecret(null, "s3cret"), false);
  assert.equal(verifyCronSecret("Bearer x", undefined), false);
});
