import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire as makeRequire } from "node:module";
import { test } from "node:test";

const load = makeRequire(import.meta.url);
const { providerKeyFrom, insertSupplierOnce } = load("../infra/lambda/supplier-registry.js");

type Row = Record<string, unknown>;
/** A tiny stand-in for the table: enforces UNIQUE (tenant_id, store_id, supplier_code) and honours ON CONFLICT DO NOTHING. */
function fakeDatabase() {
  const rows: Row[] = [];
  return {
    rows,
    async query(sql: string, params: unknown[]) {
      await new Promise(resolve => setTimeout(resolve, Math.random() * 5));
      if (/^INSERT/.test(sql)) {
        const [tenant, store, code] = params;
        if (rows.some(r => r.tenant_id === tenant && r.store_id === store && r.supplier_code === code)) {
          if (/ON CONFLICT \(tenant_id, store_id, supplier_code\) DO NOTHING/.test(sql)) return { rowCount: 0, rows: [] };
          throw new Error("duplicate key value violates unique constraint");
        }
        const row = { id: `id-${rows.length + 1}`, tenant_id: tenant, store_id: store, supplier_code: code, name: params[3] };
        rows.push(row);
        return { rowCount: 1, rows: [row] };
      }
      const found = rows.filter(r => r.tenant_id === params[0] && r.store_id === params[1] && r.supplier_code === params[2]);
      return { rowCount: found.length, rows: found };
    },
  };
}
const values = (supplierCode: string) => ({ tenantId: "t1", storeId: "s1", supplierCode, name: "Printful", supplierType: "dropship", marketCode: "GB", fulfilmentModel: "supplier_fulfilled", contactName: null, contactEmail: null, contactPhone: null, website: "https://www.printful.com" });

test("provider keys are validated and normalised", () => {
  assert.equal(providerKeyFrom({ providerKey: " printful " }), "PRINTFUL");
  assert.equal(providerKeyFrom({}), null);
  assert.equal(providerKeyFrom({ providerKey: "" }), null);
  for (const bad of ["a", "1ABC", "has space", "x".repeat(40), "DROP;TABLE"]) assert.throws(() => providerKeyFrom({ providerKey: bad }), /Provider key/);
});

test("two staff sessions adding Printful at the same moment create exactly one record", async () => {
  const db = fakeDatabase();
  const results = await Promise.all([insertSupplierOnce(db, values("PRINTFUL"), "PRINTFUL"), insertSupplierOnce(db, values("PRINTFUL"), "PRINTFUL"), insertSupplierOnce(db, values("PRINTFUL"), "PRINTFUL")]);
  assert.equal(db.rows.length, 1);
  assert.equal(results.filter(r => r.created).length, 1);
  assert(results.every(r => r.row.id === db.rows[0].id));
});

test("an ordinary supplier without a provider key still gets its own record every time", async () => {
  const db = fakeDatabase();
  await insertSupplierOnce(db, values("SUP-AAAA"), null);
  await insertSupplierOnce(db, values("SUP-BBBB"), null);
  assert.equal(db.rows.length, 2);
});

test("the Lambda uses the provider key as the supplier code, replies 200 for an existing record, and the card sends the key", () => {
  const lambda = readFileSync("infra/lambda/index.js", "utf8");
  assert.match(lambda, /const supplierCode = providerKey \|\|/);
  assert.match(lambda, /insertSupplierOnce\(tx,/);
  assert.match(lambda, /supplier\.created === false \? 200 : 201/);
  const card = readFileSync("components/admin/PrintfulSupplierCard.tsx", "utf8");
  assert.match(card, /providerKey: PRINTFUL_SUPPLIER\.code/);
  const migration = readFileSync("database/migrations/0012_supplier_registry.sql", "utf8");
  assert.match(migration, /UNIQUE \(tenant_id, store_id, supplier_code\)/);
});
