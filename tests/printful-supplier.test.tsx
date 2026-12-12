import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import PrintfulSupplierCard from "../components/admin/PrintfulSupplierCard";
import { HAMMY_PRINT_PRODUCTS } from "../lib/hammy-pilot";
import { HAMMY_HELD_PRODUCT_IDS } from "../lib/hammy-fulfilment-map";
import { PRINTFUL_PRODUCT_LINKS, PRINTFUL_SUPPLIER, findPrintfulRegistryRecord, printfulSupplierProducts } from "../lib/hammy-printful";

test("every Hammy print product is linked to Printful once, and nothing else is", () => {
  const ids = PRINTFUL_PRODUCT_LINKS.map(link => link.productId).sort();
  assert.deepEqual(ids, HAMMY_PRINT_PRODUCTS.map(product => product.id).filter(id => !HAMMY_HELD_PRODUCT_IDS.includes(id)).sort());
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(printfulSupplierProducts().length, 5);
  assert(PRINTFUL_PRODUCT_LINKS.every(link => /^\d{6,}$/.test(link.testDraftOrderId)));
});

test("Printful's pilot status is honest: drafts tested, live fulfilment pending", () => {
  assert.equal(PRINTFUL_SUPPLIER.status, "Drafts tested · Live fulfilment pending");
  assert.equal(PRINTFUL_SUPPLIER.draftsPage, "/admin/printful");
});

test("an existing registry record is found so a second one is never offered", () => {
  assert.equal(findPrintfulRegistryRecord([{ name: "Acme" }, { name: "Printful", website: null }])?.name, "Printful");
  assert.equal(findPrintfulRegistryRecord([{ name: "Acme", website: "https://www.printful.com" }])?.name, "Acme");
  assert.equal(findPrintfulRegistryRecord([{ name: "Acme" }]), undefined);
});

test("the Suppliers card shows status, the five products and an add button only until a record exists", () => {
  const add = renderToStaticMarkup(<PrintfulSupplierCard suppliers={[]} loaded onAdded={() => {}} />);
  assert.match(add, /Drafts tested · Live fulfilment pending/);
  assert.match(add, /Add Printful to registry/);
  assert.match(add, /href="\/admin\/printful"/);
  for (const name of ["Build Slowly tee", "Still Becoming hoodie", "Steady Always polo", "Quiet Confidence crop top", "Steady Always dad cap"]) assert.match(add, new RegExp(name));
  assert.match(add, /Orders handled by Printful: none yet/);
  assert.match(add, /Hammy checkout is not live/);
  const have = renderToStaticMarkup(<PrintfulSupplierCard suppliers={[{ id: "abc", name: "Printful", supplierCode: "S1" }]} loaded onAdded={() => {}} />);
  assert.doesNotMatch(have, /Add Printful to registry/);
  assert.match(have, /\/admin\/suppliers\/abc/);
  const waiting = renderToStaticMarkup(<PrintfulSupplierCard suppliers={[]} loaded={false} onAdded={() => {}} />);
  assert.match(waiting, /<button[^>]*disabled/);
});
