import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import HammyShop from "../components/pilots/HammyShop";
import { HAMMY_CATALOGUE_MODE, HAMMY_PILOT, HAMMY_PRINT_PRODUCTS, HAMMY_SAMPLE_PRODUCTS, HAMMY_SUPPLIER_HELD_PRODUCTS } from "../lib/hammy-pilot";

test("launch is the default catalogue and shows the real print products plus held supplier items", () => {
  assert.equal(HAMMY_CATALOGUE_MODE, "launch");
  assert.deepEqual(HAMMY_SAMPLE_PRODUCTS.map(item => item.id), [...HAMMY_PRINT_PRODUCTS, ...HAMMY_SUPPLIER_HELD_PRODUCTS].map(item => item.id));
  assert.equal(HAMMY_PRINT_PRODUCTS.length, 10);
  assert.equal(HAMMY_SUPPLIER_HELD_PRODUCTS.length, 16);
  assert.deepEqual([...HAMMY_PILOT.departments], ["Women", "Men", "Accessories", "Home & Storage", "Kitchen", "Pets", "Travel & Beauty"]);
  for (const product of HAMMY_SUPPLIER_HELD_PRODUCTS) {
    assert.match(product.id, /^hammy-cj-/);
    assert(HAMMY_PILOT.departments.includes(product.category));
    assert.match(product.description, /Held preview/);
  }
});

test("every launch product uses its verified Printful mockup, not stock photography", () => {
  for (const product of HAMMY_PRINT_PRODUCTS) {
    if (product.image.startsWith("https://files.cdn.printful.com/products/")) { assert.match(product.image, /\.jpg$/); }
    else {
      assert.match(product.image, /^\/hammy-prints\/hammy-print-[a-z-]+\.webp$/);
      assert(existsSync(`public${product.image}`), product.image);
    }
    assert(product.images.every(src => !src.includes("unsplash")));
  }
});

test("the home page renders with the launch catalogue and no sportswear or footwear promises", () => {
  const html = renderToStaticMarkup(<HammyShop route={{ view: "home" }} />);
  assert.match(html, /Still Becoming hoodie/);
  assert.doesNotMatch(html, /Footwear|Sportswear|unsplash/);
});

test("the default is launch unless the demo switch is set explicitly", () => {
  assert.match(readFileSync("lib/hammy-pilot.ts", "utf8"), /NEXT_PUBLIC_HAMMY_CATALOGUE==='demo'\?'demo':'launch'/);
});
