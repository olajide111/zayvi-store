import { parseMerchantKredalConnection, type MerchantKredalConnection } from "./merchant-kredal-connection";
import { readMerchantDelivery } from "./merchant-delivery-db";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

export async function readMerchantKredalSetup(client: StoreDatabaseClient, context: StoreRequestContext) {
  const delivery = await readMerchantDelivery(client, context, "NG");
  if (delivery?.market !== "NG" || !delivery.settings) return { ready: false, connection: null };

  const { rows } = await client.query(`
    SELECT external_connection_id AS id, status,
      CASE WHEN status = 'pending' THEN metadata->>'approveUrl' END AS "approvalUrl"
    FROM public.commerce_payment_connections
    WHERE tenant_id = $1 AND store_id = $2 AND platform = 'kredal' AND metadata->>'mode' = 'test'
  `, [context.tenantId, context.store.id]);
  const connection = rows.length ? parseMerchantKredalConnection(rows[0]) : null;
  if (rows.length && !connection) throw new Error("Stored test connection is invalid.");
  return { ready: true, connection };
}

export async function saveMerchantKredalConnection(
  client: StoreDatabaseClient, context: StoreRequestContext, connection: MerchantKredalConnection,
) {
  const current = await readMerchantKredalSetup(client, context);
  if (!current.ready) throw new Error("Nigeria delivery setup is required.");
  const { rows } = await client.query(`
    INSERT INTO public.commerce_payment_connections
      (tenant_id, store_id, platform, external_connection_id, status, approved_at, revoked_at, metadata)
    VALUES ($1, $2, 'kredal', $3, $4, CASE WHEN $4='active' THEN now() END,
      CASE WHEN $4='revoked' THEN now() END, jsonb_build_object('mode','test','approveUrl',$5::text))
    ON CONFLICT (tenant_id, store_id, platform) DO UPDATE
      SET external_connection_id=EXCLUDED.external_connection_id, status=EXCLUDED.status, metadata=EXCLUDED.metadata, updated_at=now(),
          approved_at=CASE WHEN EXCLUDED.status='pending' THEN NULL
            ELSE COALESCE(commerce_payment_connections.approved_at,EXCLUDED.approved_at) END,
          revoked_at=EXCLUDED.revoked_at
      WHERE commerce_payment_connections.metadata->>'mode'='test'
        AND (
          (commerce_payment_connections.external_connection_id=EXCLUDED.external_connection_id
            AND (commerce_payment_connections.status='pending' OR EXCLUDED.status='revoked'))
          OR (commerce_payment_connections.external_connection_id<>EXCLUDED.external_connection_id
            AND commerce_payment_connections.status='revoked' AND EXCLUDED.status='pending')
        )
    RETURNING id
  `, [context.tenantId, context.store.id, connection.id, connection.status, connection.approvalUrl]);
  const saved = await readMerchantKredalSetup(client, context);
  if (!rows.length && saved.connection?.id !== connection.id) throw new Error("A different payment connection exists.");
  return saved;
}
