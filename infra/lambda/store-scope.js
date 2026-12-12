"use strict";

/**
 * Which store does an order or product belong to?
 * The store comes from the trusted Next.js server, never from the browser, and is limited to a fixed list.
 * "main" is Ola's pilot catalogue. Rows with no store are treated as main for compatibility.
 */
const ORDER_STORE_SLUGS = ["main", "hammy"];

function normalizeOrderStoreSlug(value) {
  if (value === undefined || value === null || value === "") return "main";
  if (typeof value === "string" && ORDER_STORE_SLUGS.includes(value)) return value;
  const error = new Error("Unknown store.");
  error.statusCode = 400;
  throw error;
}

/** True when a catalogue row may be sold by this store. A foreign row looks the same as a missing one. */
function productBelongsToStore(row, store) {
  if (!row || !store) return false;
  if (store.slug === "main") return row.store_id === null || row.store_id === undefined || row.store_id === store.id;
  return row.store_id === store.id;
}

/** SQL fragment: keep rows that belong to Ola's main catalogue (no store, or the main store). */
const MAIN_CATALOGUE_ONLY_SQL = `AND NOT EXISTS (
  SELECT 1 FROM stores other_store
  WHERE other_store.tenant_id = tcp.tenant_id
    AND other_store.id = tcp.store_id
    AND other_store.slug <> 'main'
)`;

module.exports = { ORDER_STORE_SLUGS, normalizeOrderStoreSlug, productBelongsToStore, MAIN_CATALOGUE_ONLY_SQL };
