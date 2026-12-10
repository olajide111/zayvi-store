const test = require("node:test");
const assert = require("node:assert/strict");
const { adminImageRights, storefrontImage } = require("../infra/lambda/supplier-image-rights");

const supplierProduct = {
  discoverySource: "supplier_feed",
  image: "https://cc.cjdropshipping.com/a.jpg",
  imageRights: { supplierId: "s1", sourceUrl: "https://cc.cjdropshipping.com/a.jpg", marketCode: "GB", scope: "storefront" }
};
const own = "https://d1.cloudfront.net/products/x.png";

test("a replacement stays hidden until the exact image is approved", () => {
  assert.equal(storefrontImage({ ...supplierProduct, image: own }, "GB"), "");
});

test("with an evidence note the new photo is recorded and shown", () => {
  const rights = adminImageRights(supplierProduct, own, "Own photo taken 5 Dec 2026", "GB");
  assert.equal(rights.sourceUrl, own);
  assert.equal(rights.supplierId, "s1");
  assert.equal(rights.setBy, "admin");
  assert.equal(storefrontImage({ ...supplierProduct, image: own, imageRights: rights }, "GB"), own);
});

test("a missing or short note is refused", () => {
  assert.throws(() => adminImageRights(supplierProduct, own, "", "GB"), /where this photo came from/);
  assert.throws(() => adminImageRights(supplierProduct, own, "photo", "GB"), (e) => e.statusCode === 400);
  assert.throws(() => adminImageRights(supplierProduct, own, "x".repeat(1001), "GB"), (e) => e.statusCode === 400);
});

test("clearing the photo removes the old record", () => {
  assert.equal(adminImageRights(supplierProduct, "", undefined, "GB"), null);
});

test("a product with no earlier record uses its actual market", () => {
  const rights = adminImageRights({ discoverySource: "supplier_feed", image: "" }, own, "Own photo, taken by Ola", "NG");
  assert.equal(rights.marketCode, "NG");
  assert.equal(rights.supplierId, null);
});

test("updating or clearing an image cannot replace another market's authorisation", () => {
  assert.throws(() => adminImageRights(supplierProduct, own, "Photographed in house", "NG"), (error) => error.statusCode === 409);
  assert.throws(() => adminImageRights(supplierProduct, "", undefined, "NG"), (error) => error.statusCode === 409);
  assert.throws(() => adminImageRights(supplierProduct, own, "Photographed in house", null), (error) => error.statusCode === 409);
});
