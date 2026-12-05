# Handoff to Team One: a changed photo on a supplier product is hidden

**Owner-visible symptom.** In Admin > Products, Ola edits a product that came from the CJ/supplier feed, sets a new photo (her own, or the CJ photo copied into Zayvi storage), and saves. The product saves, but the shop and the product list show no photo. The Products page warns "the shop is not showing this photo yet".

**Cause (verified in code).** `storefrontImage()` in `infra/lambda/supplier-image-rights.js` returns the image of a `discoverySource: "supplier_feed"` product only when `attributes.imageRights.sourceUrl` equals `attributes.image`. The product PATCH (`infra/lambda/index.js`, around line 540) writes the new `image` but keeps the old `imageRights`, so the two no longer match and the image reads as empty. Extra gallery images are never shown for supplier products either (`storefrontGallery`); that is a separate decision.

**Fix (small, Lambda only, no migration).** When an admin changes the photo of a supplier-feed product, record new rights for the new link, with a written source note. The Products page already sends the note as `imageEvidence` on the PATCH (Team Two change, extra field is ignored by today's Lambda). This keeps your rule that a supplier photo needs a recorded source.

Team Two did **not** edit `infra/` (your open PR #230 changes `infra/lambda/index.js`). Apply this on your branch and deploy as usual.

## 1. `infra/lambda/supplier-image-rights.js`

```diff
diff --git infra/lambda/supplier-image-rights.js infra/lambda/supplier-image-rights.js
index 5a6915d..9425c38 100644
--- infra/lambda/supplier-image-rights.js
+++ infra/lambda/supplier-image-rights.js
@@ -41,4 +41,31 @@ function storefrontImage(attributes, marketCode) {
   return rights?.scope === "storefront" && rights.marketCode === marketCode && rights.sourceUrl === image ? image : "";
 }
 
-module.exports = { reviewSupplierImage, storefrontImage };
+/**
+ * An admin changes the photo of a product that came from a supplier feed (Products > Edit).
+ * Returns the imageRights to store: an object to record, or null to remove the old record
+ * (the photo was cleared). The admin must say where the photo came from, because the
+ * storefront shows a supplier-feed photo only when imageRights names that exact link.
+ */
+function adminImageRights(currentAttributes, nextImage, evidenceInput, now = new Date()) {
+  if (!nextImage) return null;
+  const evidence = typeof evidenceInput === "string" ? evidenceInput.trim() : "";
+  if (evidence.length < 10 || evidence.length > 1000 || evidence.includes("\u0000")) {
+    throw Object.assign(
+      new Error("Say where this photo came from (at least 10 characters) to use it on a supplier product."),
+      { statusCode: 400 }
+    );
+  }
+  const previous = currentAttributes?.imageRights;
+  return {
+    supplierId: previous?.supplierId ?? null,
+    sourceUrl: nextImage,
+    marketCode: previous?.marketCode || "GB",
+    scope: "storefront",
+    evidence,
+    reviewedAt: now.toISOString(),
+    setBy: "admin"
+  };
+}
+
+module.exports = { reviewSupplierImage, storefrontImage, adminImageRights };
```

## 2. `infra/lambda/index.js`

Import it (line 15):

```js
const { reviewSupplierImage, storefrontImage, adminImageRights } = require("./supplier-image-rights");
```

In the product PATCH, after `const nextAttributes = { ...currentAttributes, category, image, images: gallery.images, desc, longDesc };`:

```js
if (currentAttributes.discoverySource === "supplier_feed" && image !== (currentAttributes.image || "")) {
  const rights = adminImageRights(currentAttributes, image, input?.imageEvidence);
  if (rights === null) delete nextAttributes.imageRights;
  else nextAttributes.imageRights = rights;
}
```

The PATCH only reads the GB market row, so the new rights are GB. Nigeria needs its own decision when a NG edit path exists.

## 3. Test (passes 5/5 against the patched module in a scratch copy)

Save as `tests/supplier-image-rights.test.cjs` (adjust the require path) and register it in CI.

```js
const test = require("node:test");
const assert = require("node:assert/strict");
const { adminImageRights, storefrontImage } = require("./supplier-image-rights");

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
```

## 4. Check after deploy

1. Edit a CJ product in Products, set an uploaded photo, save: the photo shows in the list and on the product page.
2. Save with a changed photo but an empty note (call the API directly): 400 "Say where this photo came from".
3. Clear the photo: the old rights record is removed.
