"use strict";

function isUsStorefrontCatalogueRequest(event, functionName) {
  const context = event?.requestContext;
  return functionName === "zayvi-preview-api" && context?.http?.method === "GET" && !context.apiId;
}

async function readUsStorefrontCatalogue(tx, tenantId) {
  const { rows } = await tx.query(
    `
      SELECT cp.id, cp.canonical_code, cp.slug, cp.name, cp.product_type,
             cp.lifecycle_status, cp.attributes, tcp.status AS tenant_status,
             tpm.customer_price, tpm.currency_code, tpm.market_code,
             tpm.publication_status, tpm.availability_status, tcp.updated_at
      FROM tenant_catalogue_products tcp
      JOIN stores s
        ON s.tenant_id = tcp.tenant_id
       AND s.slug = 'main'
       AND s.status = 'active'
       AND (s.id = tcp.store_id OR tcp.store_id IS NULL)
      JOIN catalogue_products cp ON cp.id = tcp.product_id
      JOIN tenant_product_markets tpm
        ON tpm.tenant_id = tcp.tenant_id
       AND tpm.tenant_catalogue_product_id = tcp.id
      WHERE tcp.tenant_id = $1
        AND tcp.status = 'active'
        AND cp.lifecycle_status = 'active'
        AND tpm.market_code = 'US'
        AND tpm.currency_code = 'USD'
        AND tpm.compliance_status = 'approved'
        AND tpm.publication_status = 'published'
        AND tpm.availability_status IN ('available', 'limited_stock')
        AND tpm.customer_price > 0
        AND tpm.customer_price = round(tpm.customer_price, 2)
      ORDER BY tcp.updated_at DESC, cp.name ASC, cp.id
    `,
    [tenantId]
  );
  return rows;
}

module.exports = { isUsStorefrontCatalogueRequest, readUsStorefrontCatalogue };
