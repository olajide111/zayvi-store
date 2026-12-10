const cjCostMigration = "0036_cj_discovery_costs.sql";
const cjSourcePrefix = "cj-dropshipping listV2 ";
const productId = /^[A-Za-z0-9_-]{1,64}$/;

function validUsd(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value < 1e9;
}

function cjImportCosts(item, sourceType, sourceReference) {
  if (sourceType !== "connector" || !sourceReference?.startsWith(cjSourcePrefix) ||
      item.originalCurrency !== "USD" || !validUsd(item.originalUnitCost) ||
      typeof item.fxRate !== "number" || !Number.isFinite(item.fxRate) ||
      item.fxRate <= 0 || item.fxRate >= 1e9) return null;
  return { usdUnitCost: item.originalUnitCost, usdRate: item.fxRate };
}

async function recordCjCostRefresh(tx, tenantId, input) {
  const { marketCode, observedAt, items } = input ?? {};
  const observedTime = typeof observedAt === "string" ? Date.parse(observedAt) : NaN;
  if (!["GB", "NG"].includes(marketCode) || !Number.isFinite(observedTime) || observedTime > Date.now() + 60_000 ||
      !Array.isArray(items) || items.length === 0 || items.length > 8) {
    throw Object.assign(new Error("Send a market, observation time and one to eight CJ price observations."), { statusCode: 400 });
  }
  const ids = new Set();
  for (const item of items) {
    if (typeof item?.externalProductId !== "string" || !productId.test(item.externalProductId) ||
        !validUsd(item.usdUnitCost) || ids.has(item.externalProductId)) {
      throw Object.assign(new Error("Each CJ price must have a unique product ID and a valid USD amount."), { statusCode: 400 });
    }
    ids.add(item.externalProductId);
  }

  const updated = await tx.query(`
    UPDATE commerce_product_discovery_candidates c
       SET cj_latest_usd_unit_cost = observations.usd_unit_cost,
           cj_last_cost_refreshed_at = $3::timestamptz
      FROM jsonb_to_recordset($4::jsonb) AS observations(external_id text, usd_unit_cost numeric),
           commerce_suppliers s,
           commerce_supplier_feed_batches batch
     WHERE c.tenant_id = $1
       AND c.external_product_id = observations.external_id
       AND c.status = 'approved'
       AND s.tenant_id = c.tenant_id AND s.id = c.supplier_id AND s.market_code = $2
       AND batch.tenant_id = c.tenant_id AND batch.id = c.feed_batch_id
       AND batch.source_type = 'connector' AND starts_with(batch.source_reference, $5)
       AND (c.cj_last_cost_refreshed_at IS NULL OR c.cj_last_cost_refreshed_at < $3::timestamptz)
     RETURNING c.id, c.external_product_id, c.cj_latest_usd_unit_cost, c.cj_last_cost_refreshed_at
  `, [tenantId, marketCode, new Date(observedTime).toISOString(), JSON.stringify(items.map(item => ({
    external_id: item.externalProductId,
    usd_unit_cost: item.usdUnitCost
  }))), cjSourcePrefix]);
  return updated.rows.map(row => ({
    candidateId: row.id,
    externalProductId: row.external_product_id,
    latestUnitCostUsd: Number(row.cj_latest_usd_unit_cost),
    lastCostRefreshedAt: row.cj_last_cost_refreshed_at
  }));
}

module.exports = { cjCostMigration, cjImportCosts, recordCjCostRefresh };
