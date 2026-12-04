const { interestPerMarketLimit, parseStorefrontInterest } = require("../../lib/storefront-interest");
const { checkoutError } = require("./checkout-delivery");

const interestMigration = "0034_storefront_interest.sql";

async function saveStorefrontInterest({ getPool, withTenant }, input) {
  const parsed = parseStorefrontInterest(input);
  if (!parsed) throw checkoutError("Enter a valid email address and tick the box to be contacted.");

  const client = await getPool().connect();
  try {
    return await withTenant(client, async (tx, tenantId) => {
      const store = await tx.query(
        `SELECT id FROM stores WHERE tenant_id = $1 AND slug = 'main' AND status = 'active'`,
        [tenantId]
      );
      if (!store.rowCount) throw checkoutError("Active storefront unavailable.", 404);
      const storeId = store.rows[0].id;

      const existing = await tx.query(
        `SELECT 1 FROM commerce_storefront_interest
         WHERE tenant_id = $1 AND store_id = $2 AND market_code = $3 AND email = $4`,
        [tenantId, storeId, parsed.market, parsed.email]
      );
      // Same answer for new and repeat sign-ups, so the form cannot be used to check who has signed up.
      if (existing.rowCount) return { saved: true };

      const count = await tx.query(
        `SELECT count(*)::int AS total FROM commerce_storefront_interest
         WHERE tenant_id = $1 AND store_id = $2 AND market_code = $3`,
        [tenantId, storeId, parsed.market]
      );
      if (count.rows[0].total >= interestPerMarketLimit) throw checkoutError("Sign-ups are full for now.", 429);

      await tx.query(
        `INSERT INTO commerce_storefront_interest (tenant_id, store_id, market_code, email)
         VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [tenantId, storeId, parsed.market, parsed.email]
      );
      return { saved: true };
    });
  } finally {
    client.release();
  }
}

async function listStorefrontInterest({ getPool, withTenant }) {
  const client = await getPool().connect();
  try {
    return await withTenant(client, async (tx, tenantId) => {
      const totals = await tx.query(
        `SELECT market_code, count(*)::int AS total FROM commerce_storefront_interest
         WHERE tenant_id = $1 GROUP BY market_code ORDER BY market_code`,
        [tenantId]
      );
      const latest = await tx.query(
        `SELECT market_code, email, created_at FROM commerce_storefront_interest
         WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 500`,
        [tenantId]
      );
      return {
        totals: totals.rows.map((row) => ({ market: row.market_code, total: row.total })),
        latest: latest.rows.map((row) => ({ market: row.market_code, email: row.email, createdAt: row.created_at }))
      };
    });
  } finally {
    client.release();
  }
}

module.exports = { interestMigration, saveStorefrontInterest, listStorefrontInterest };
