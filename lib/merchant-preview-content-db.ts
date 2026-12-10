import { randomUUID } from "node:crypto";
import type { MerchantPreviewContent, MerchantPreviewCopy } from "./merchant-preview-content";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

export type PreviewContentUpdate = {
  copy: MerchantPreviewCopy;
  revision: string | null;
  publish: boolean;
};

export async function readMerchantPreviewContent(client: StoreDatabaseClient, context: StoreRequestContext): Promise<MerchantPreviewContent> {
  const { rows } = await client.query(`
    SELECT setup_profile->'merchantContent' AS content FROM public.stores
    WHERE tenant_id = $1 AND id = $2
  `, [context.tenantId, context.store.id]);
  if (rows.length !== 1) throw new Error("Store content is unavailable.");
  return (rows[0].content as MerchantPreviewContent | null) ?? { draft: null, published: null, revision: null };
}

export async function saveMerchantPreviewContent(client: StoreDatabaseClient, context: StoreRequestContext, input: PreviewContentUpdate) {
  const current = await readMerchantPreviewContent(client, context);
  if (current.revision !== input.revision) return { conflict: true };
  // Older workspace clients can edit copy without submitting the saved design.
  const savedDesign = current.draft?.design ?? current.published?.design;
  const copy = !input.copy.design && savedDesign ? { ...input.copy, design: savedDesign } : input.copy;
  const next = {
    draft: copy,
    published: input.publish ? copy : current.published,
    revision: randomUUID(),
  };
  const { rows } = await client.query(`
    UPDATE public.stores SET setup_profile = jsonb_set(setup_profile, '{merchantContent}', $3::jsonb)
    WHERE tenant_id = $1 AND id = $2
      AND (setup_profile->'merchantContent'->>'revision') IS NOT DISTINCT FROM $4::text
    RETURNING id
  `, [context.tenantId, context.store.id, JSON.stringify(next), input.revision]);
  return rows.length === 1 ? next : { conflict: true };
}
