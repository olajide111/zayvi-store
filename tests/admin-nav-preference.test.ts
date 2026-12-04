import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ADMIN_NAV_COLLAPSED_KEY, readNavCollapsed, writeNavCollapsed } from "../lib/admin-nav-preference";

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
};

test("expanded by default, collapsed only when saved as 1", () => {
  const storage = memory();
  assert.equal(readNavCollapsed(storage), false);
  writeNavCollapsed(storage, true);
  assert.equal(storage.data.get(ADMIN_NAV_COLLAPSED_KEY), "1");
  assert.equal(readNavCollapsed(storage), true);
  writeNavCollapsed(storage, false);
  assert.equal(readNavCollapsed(storage), false);
  storage.data.set(ADMIN_NAV_COLLAPSED_KEY, "yes");
  assert.equal(readNavCollapsed(storage), false);
});

test("missing or blocked storage never throws and means expanded", () => {
  const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  assert.equal(readNavCollapsed(null), false);
  assert.equal(readNavCollapsed(undefined), false);
  assert.equal(readNavCollapsed(blocked), false);
  assert.doesNotThrow(() => writeNavCollapsed(blocked, true));
  assert.doesNotThrow(() => writeNavCollapsed(null, true));
});

test("the phone tab bar has labelled hide and show controls and still hides on desktop", () => {
  const source = readFileSync("components/admin/AdminMobileNav.tsx", "utf8");
  assert.match(source, /aria-label="Hide navigation tabs to the side"/);
  assert.match(source, /aria-label="Show navigation tabs"/);
  assert.match(source, /min-h-12 min-w-12/);
  assert.equal((source.match(/lg:hidden/g) ?? []).length >= 3, true);
});
