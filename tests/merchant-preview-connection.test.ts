import assert from "node:assert/strict";
import { test } from "node:test";
import { identifyMerchantPreviewConnection } from "../lib/merchant-preview-connection";

const preview = { VERCEL: "1", VERCEL_ENV: "preview" };
const url = "https://preview.zayvi.store/api/owner/registration/start";

test("uses the Vercel ingress address and normalises IPv6", async () => {
  const request = (address: string) => new Request(url, {headers: {
    "x-vercel-forwarded-for": address,
    "x-forwarded-for": "203.0.113.21",
    "x-real-ip": "203.0.113.22",
  }});
  assert.equal(await identifyMerchantPreviewConnection(request("192.0.2.14"), preview), "192.0.2.14");
  assert.equal(await identifyMerchantPreviewConnection(request("2001:0DB8:0:0:0:0:0:1"), preview), "2001:db8::1");
});

test("denies missing, ambiguous or invalid addresses without fallback", async () => {
  assert.equal(await identifyMerchantPreviewConnection(new Request(url, {headers: {
    "x-forwarded-for": "192.0.2.14",
  }}), preview), null);

  for (const address of ["192.0.2.14, 192.0.2.15", "192.0.2.14:8080", "fe80::1%eth0", "unknown"]) {
    assert.equal(await identifyMerchantPreviewConnection(new Request(url, {headers: {
      "x-vercel-forwarded-for": address,
    }}), preview), null);
  }
});

test("denies requests outside the hosted Preview origin", async () => {
  const init = {headers: {"x-vercel-forwarded-for": "192.0.2.14"}};
  assert.equal(await identifyMerchantPreviewConnection(new Request(url, init), { VERCEL_ENV: "preview" }), null);
  assert.equal(await identifyMerchantPreviewConnection(new Request(url, init), { VERCEL: "1", VERCEL_ENV: "production" }), null);
  assert.equal(await identifyMerchantPreviewConnection(new Request("https://zayvi.store", init), preview), null);
});
