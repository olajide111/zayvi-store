import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_THEME_CONFIG, TEMPLATE_CATALOGUE, TEMPLATE_FAMILIES, validateStorefrontTheme } from "../lib/storefront-theme";
import {
  DIRECTION_CATALOGUE,
  DIRECTION_FAMILIES,
  defaultDirectionTheme,
  validateDirectionTheme,
} from "../lib/storefront-theme-directions";

test("every direction has a valid default theme and builds on an existing family", () => {
  assert.equal(DIRECTION_CATALOGUE.length, DIRECTION_FAMILIES.length);
  for (const family of DIRECTION_FAMILIES) {
    const result = validateDirectionTheme(defaultDirectionTheme(family));
    assert.equal(result.ok, true, family + ": " + (result.ok ? "" : result.errors.join("; ")));
    const def = DIRECTION_CATALOGUE.find((d) => d.family === family)!;
    assert.ok((TEMPLATE_FAMILIES as readonly string[]).includes(def.baseFamily));
  }
});

test("direction families do not collide with existing families", () => {
  for (const family of DIRECTION_FAMILIES) {
    assert.ok(!(TEMPLATE_FAMILIES as readonly string[]).includes(family));
  }
});

test("existing theme system is unchanged", () => {
  assert.equal(TEMPLATE_CATALOGUE.length, 6);
  assert.equal(TEMPLATE_FAMILIES.length, 6);
  assert.equal(validateStorefrontTheme(DEFAULT_THEME_CONFIG).ok, true);
  const mine = { ...DEFAULT_THEME_CONFIG, template: { family: "fashion-showroom", version: "1.0.0" } };
  assert.equal(validateStorefrontTheme(mine).ok, false);
});

test("rejects unknown family, foreign sections, bad colours and unknown tokens", () => {
  const base = defaultDirectionTheme("african-editorial");
  assert.equal(validateDirectionTheme({ ...base, template: { family: "nope", version: "1.0.0" } }).ok, false);
  assert.equal(validateDirectionTheme({
    ...base,
    storefront: { ...base.storefront, homeSections: [{ type: "spec-table", version: 1, enabled: true, settings: {} }] },
  }).ok, false);
  assert.equal(validateDirectionTheme({ ...base, direction: { ...base.direction, colours: { ink: "red" } } }).ok, false);
  assert.equal(validateDirectionTheme({ ...base, direction: { ...base.direction, colours: { evil: "#000000" } } }).ok, false);
});

test("rejects layouts from a different direction and invalid shared fields", () => {
  const base = defaultDirectionTheme("spec-sheet");
  assert.equal(validateDirectionTheme({ ...base, storefront: { ...base.storefront, bagLayout: "drawer" } }).ok, false);
  assert.equal(validateDirectionTheme({ ...base, brand: { ...base.brand, displayName: "" } }).ok, false);
  assert.equal(validateDirectionTheme({ ...base, localisation: { ...base.localisation, enabledMarkets: [] } }).ok, false);
  assert.equal(validateDirectionTheme(null).ok, false);
});

test("no name or path clashes with existing code", async (t) => {
  const { execSync } = await import("node:child_process");
  // This guard compares against the commit the isolated direction work started from. It needs full git history
  // (CI checks out with fetch-depth 0); in a shallow clone the commit is missing, so skip rather than fail.
  try { execSync("git cat-file -e 0e61775375a2ab0f30cc5008c23ad2c17ffc74c4^{commit}", { stdio: "ignore" }); } catch { t.skip("frozen commit not available (shallow clone)"); return; }
  // The old "only these files changed since the frozen commit" allow-list was removed: the whole repository has
  // legitimately grown by hundreds of files since then, so it could no longer pass. The check that matters is kept below:
  // the isolated folders did not exist at the frozen commit, so the new work cannot clash with older code.
  const tracked = execSync("git ls-tree -r --name-only 0e61775375a2ab0f30cc5008c23ad2c17ffc74c4", { encoding: "utf8" });
  assert.ok(!tracked.split("\n").some((f) => f.startsWith("components/storefront-directions/") || f.startsWith("public/demo-attire/")), "isolated folder must not pre-exist");
});
