const test = require("node:test");
const assert = require("node:assert/strict");
const { adminImageRights, storefrontImage } = require("../infra/lambda/supplier-image-rights");

const supplierProduct = {
  discoverySource: "supplier_feed",
  image: "https://cc.cjdropshipping.com/a.jpg",
  imageRights: { supplierId: "s1", sourceUrl: "https://cc.cjdropshipping.com/a.jpg", marketCode: "GB", scope: "storefront" }
};
const own = "https://d1.cloudfront.net/products/x.png";

test("today a new photo on a supplier product is hidden (the bug)", () => {
  assert.equal(storefrontImage({ ...supplierProduct, image: own }, "GB"), "");
});

test("with an evidence note the new photo is recorded and shown", () => {
  const rights = adminImageRights(supplierProduct, own, "Own photo taken 5 Dec 2026");
  assert.equal(rights.sourceUrl, own);
  assert.equal(rights.supplierId, "s1");
  assert.equal(rights.setBy, "admin");
  assert.equal(storefrontImage({ ...supplierProduct, image: own, imageRights: rights }, "GB"), own);
});

test("a missing or short note is refused", () => {
  assert.throws(() => adminImageRights(supplierProduct, own, ""), /where this photo came from/);
  assert.throws(() => adminImageRights(supplierProduct, own, "photo"), (e) => e.statusCode === 400);
  assert.throws(() => adminImageRights(supplierProduct, own, "x".repeat(1001)), (e) => e.statusCode === 400);
});

test("clearing the photo removes the old record", () => {
  assert.equal(adminImageRights(supplierProduct, "", undefined), null);
});

test("a product with no earlier record still gets a GB record", () => {
  const rights = adminImageRights({ discoverySource: "supplier_feed", image: "" }, own, "Own photo, taken by Ola");
  assert.equal(rights.marketCode, "GB");
  assert.equal(rights.supplierId, null);
});
