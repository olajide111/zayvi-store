import { randomUUID } from "node:crypto";
import { parseMerchantDelivery, type DeliveryUpdate, type MerchantDelivery } from "./merchant-delivery";
import { readFirstMerchantProduct } from "./merchant-first-product-db";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

export async function readMerchantDelivery(client: StoreDatabaseClient, context: StoreRequestContext, selectedMarket?: MerchantDelivery["market"]) {
  const market = selectedMarket ?? (await readFirstMerchantProduct(client, context))?.market;
  if (!market) return null;

  const { rows } = await client.query(`
    SELECT setup_profile->'merchantDelivery'->$3::text AS settings
    FROM public.stores WHERE tenant_id=$1::uuid AND id=$2::uuid
  `, [context.tenantId, context.store.id, market]);
  if (rows.length !== 1) throw new Error("Delivery settings are unavailable.");

  const delivery = parseMerchantDelivery({ market, settings: rows[0].settings });
  if (!delivery) throw new Error("Delivery settings are invalid.");
  return delivery;
}

export async function saveMerchantDelivery(client: StoreDatabaseClient, context: StoreRequestContext, input: DeliveryUpdate, market?: MerchantDelivery["market"]) {
  const current = await readMerchantDelivery(client, context, market);
  if (!current || (current.settings?.revision ?? null) !== input.revision) {
    return { conflict: true } as const;
  }

  const settings = { ...input, revision: randomUUID() };
  const { rows } = await client.query(`
    UPDATE public.stores
    SET setup_profile = jsonb_set(
      setup_profile, '{merchantDelivery}',
      COALESCE(setup_profile->'merchantDelivery', '{}'::jsonb) || jsonb_build_object($3::text, $4::jsonb)
    )
    WHERE tenant_id=$1::uuid AND id=$2::uuid
      AND (setup_profile->'merchantDelivery'->$3::text->>'revision') IS NOT DISTINCT FROM $5::text
    RETURNING id
  `, [context.tenantId, context.store.id, current.market, JSON.stringify(settings), input.revision]);
  if (rows.length !== 1) return { conflict: true } as const;
  return { market: current.market, settings };
}
