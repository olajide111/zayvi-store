const test = require("node:test");
const assert = require("node:assert/strict");
const { adminGalleryRights, approvedGalleryImages } = require("../infra/lambda/supplier-image-rights");
const { galleryFields, storefrontGallery } = require("../infra/lambda/product-gallery");

const main = "https://cc.cjdropshipping.com/main.jpg";
const a = "https://cc.cjdropshipping.com/a.jpg";
const b = "https://cc.cjdropshipping.com/b.jpg";
const c = "https://d1.cloudfront.net/products/c.png";
const note = "CJ written permission email, 10 Dec 2026";
const base = {
  discoverySource: "supplier_feed",
  image: main,
  images: [main, a, b],
  imageRights: { sourceUrl: main, marketCode: "GB", scope: "storefront" }
};
const right = (url, market = "GB") => ({ sourceUrl: url, marketCode: market, scope: "storefront", evidence: note });

test("extra photos of a supplier product stay hidden until each has its own record", () => {
  assert.deepEqual(storefrontGallery(base, "GB"), [main]);
  assert.deepEqual(storefrontGallery({ ...base, galleryRights: [right(a)] }, "GB"), [main, a]);
});

test("approved photos show in gallery order, not approval order", () => {
  const attributes = { ...base, images: [main, b, a], galleryRights: [right(a), right(b)] };
  assert.deepEqual(storefrontGallery(attributes, "GB"), [main, b, a]);
});

test("a record for another market or another link approves nothing", () => {
  assert.deepEqual(approvedGalleryImages({ ...base, galleryRights: [right(a, "NG")] }, "GB"), []);
  assert.deepEqual(approvedGalleryImages({ ...base, galleryRights: [right(a + "?x=1")] }, "GB"), []);
  assert.deepEqual(approvedGalleryImages({ ...base, galleryRights: [{ ...right(a), scope: "internal" }] }, "GB"), []);
});

test("the primary photo's own approval does not approve gallery photos", () => {
  assert.deepEqual(approvedGalleryImages(base, "GB"), []);
  assert.deepEqual(storefrontGallery({ ...base, image: a, images: [a], imageRights: { sourceUrl: a, marketCode: "GB", scope: "storefront" } }, "GB"), [a]);
});

test("a new photo needs its own note of 10 to 1000 characters, and the error names its position", () => {
  assert.throws(() => adminGalleryRights(base, [a, b], { [a]: note }, "GB"), (e) => e.statusCode === 400 && /gallery photo 2/.test(e.message));
  assert.throws(() => adminGalleryRights(base, [a], { [a]: "short" }, "GB"), (e) => e.statusCode === 400);
  assert.throws(() => adminGalleryRights(base, [a], { [a]: "x".repeat(1001) }, "GB"), (e) => e.statusCode === 400);
  assert.throws(() => adminGalleryRights(base, [a], { [a]: "ok enough\u0000note" }, "GB"), (e) => e.statusCode === 400);
  assert.throws(() => adminGalleryRights(base, [a], { [b]: note }, "GB"), (e) => e.statusCode === 400);
});

test("a note given for one photo does not approve another", () => {
  const rights = adminGalleryRights(base, [a], { [a]: note, [b]: note }, "GB", new Date("2026-12-10T12:00:00Z"));
  assert.equal(rights.length, 1);
  assert.equal(rights[0].sourceUrl, a);
  assert.equal(rights[0].evidence, note);
  assert.equal(rights[0].marketCode, "GB");
  assert.equal(rights[0].scope, "storefront");
  assert.equal(rights[0].setBy, "admin");
  assert.equal(rights[0].reviewedAt, "2026-12-10T12:00:00.000Z");
});

test("a photo that stays keeps its approval with no new note", () => {
  const current = { ...base, galleryRights: [right(a)] };
  const rights = adminGalleryRights(current, [a], undefined, "GB");
  assert.deepEqual(rights, [right(a)]);
});

test("replacing a photo clears the old approval and needs a note for the new one", () => {
  const current = { ...base, images: [main, a], galleryRights: [right(a)] };
  assert.throws(() => adminGalleryRights(current, [c], {}, "GB"), (e) => e.statusCode === 400);
  const rights = adminGalleryRights(current, [c], { [c]: note }, "GB");
  assert.deepEqual(rights.map((r) => r.sourceUrl), [c]);
});

test("removing every extra photo returns an empty list, so no approval is left behind", () => {
  assert.deepEqual(adminGalleryRights({ ...base, galleryRights: [right(a), right(b)] }, [], undefined, "GB"), []);
});

test("removing one photo clears only its approval and keeps the rest in the new order", () => {
  const current = { ...base, galleryRights: [right(a), right(b)] };
  assert.deepEqual(adminGalleryRights(current, [b], undefined, "GB").map((r) => r.sourceUrl), [b]);
  assert.deepEqual(adminGalleryRights(current, [b, a], undefined, "GB").map((r) => r.sourceUrl), [b, a]);
});

test("an approval recorded for another market is not carried over", () => {
  const current = { ...base, galleryRights: [right(a, "NG")] };
  assert.throws(() => adminGalleryRights(current, [a], undefined, "GB"), (e) => e.statusCode === 400);
});

test("duplicate links count once, and a missing market is refused", () => {
  assert.equal(adminGalleryRights(base, [a, a], { [a]: note }, "GB").length, 1);
  assert.throws(() => adminGalleryRights(base, [a], { [a]: note }, ""), (e) => e.statusCode === 409);
});

test("notes must be a plain object; arrays and strings give no approval", () => {
  assert.throws(() => adminGalleryRights(base, [a], [note], "GB"), (e) => e.statusCode === 400);
  assert.throws(() => adminGalleryRights(base, [a], note, "GB"), (e) => e.statusCode === 400);
});

test("products that did not come from a supplier feed are unchanged", () => {
  const own = { image: c, images: [c, "https://d1.cloudfront.net/products/d.png"] };
  assert.deepEqual(storefrontGallery(own, "GB"), own.images);
});

test("editing a shared gallery never removes another market's approval", () => {
  const foreign = right(a, "NG");
  const current = { ...base, galleryRights: [foreign] };
  assert.throws(() => adminGalleryRights(current, [], {}, "GB"), { statusCode: 409 });
  const next = adminGalleryRights(current, [a], { [a]: note }, "GB");
  assert.equal(next.find(entry => entry.marketCode === "NG"), foreign);
  assert.deepEqual(approvedGalleryImages({ ...current, galleryRights: next }, "GB"), [a]);
  assert.deepEqual(approvedGalleryImages({ ...current, galleryRights: next }, "NG"), [a]);
});

test("empty supplier primary does not promote an extra or re-add a cleared primary", () => {
  assert.deepEqual(galleryFields({ image: "", images: [a, b] }, base), { image: "", images: [a, b] });
  assert.deepEqual(galleryFields({ image: "" }, base), { image: "", images: [a, b] });
  assert.deepEqual(galleryFields({ image: "", images: [a, b] }, {}), { image: a, images: [a, b] });
});
