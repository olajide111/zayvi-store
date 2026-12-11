"use strict";

/**
 * Supplier registry helpers. A provider record (for example Printful) is added with a fixed provider key, which becomes
 * its supplier code. The existing UNIQUE (tenant_id, store_id, supplier_code) constraint then makes the insert safe across
 * two staff sessions or two servers: the second insert does nothing and the first record is returned.
 */

const PROVIDER_KEY = /^[A-Z][A-Z0-9_-]{2,30}$/;

function providerKeyFrom(input) {
  const raw = String(input?.providerKey ?? "").trim().toUpperCase();
  if (!raw) return null;
  if (!PROVIDER_KEY.test(raw)) {
    const error = new Error("Provider key must be 3 to 31 letters, digits, - or _ and start with a letter.");
    error.statusCode = 400;
    throw error;
  }
  return raw;
}

/** Inserts the supplier, or returns the existing record with the same provider key. `created` says which happened. */
async function insertSupplierOnce(tx, values, providerKey) {
  const columns = `tenant_id, store_id, supplier_code, name, supplier_type, market_code, fulfilment_model, verification_status, contact_name, contact_email, contact_phone, website`;
  const params = [values.tenantId, values.storeId, values.supplierCode, values.name, values.supplierType, values.marketCode, values.fulfilmentModel, values.contactName, values.contactEmail, values.contactPhone, values.website];
  const sql = `INSERT INTO commerce_suppliers (${columns}) VALUES ($1,$2,$3,$4,$5,$6,$7,'pending_review',$8,$9,$10,$11)`
    + (providerKey ? ` ON CONFLICT (tenant_id, store_id, supplier_code) DO NOTHING` : ``) + ` RETURNING *`;
  const inserted = await tx.query(sql, params);
  if (inserted.rowCount > 0) return { row: inserted.rows[0], created: true };
  const existing = await tx.query(`SELECT * FROM commerce_suppliers WHERE tenant_id = $1 AND store_id = $2 AND supplier_code = $3 LIMIT 1`, [values.tenantId, values.storeId, values.supplierCode]);
  if (existing.rowCount === 0) throw new Error("Supplier insert conflicted but no existing record was found.");
  return { row: existing.rows[0], created: false };
}

module.exports = { providerKeyFrom, insertSupplierOnce };
