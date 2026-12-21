import { readExpiredPreviewHolds, type PreviewStockScope } from "./merchant-preview-stock-db";
import { parsePreviewStockCheckpoints, previewStockHeartbeatMs, type PreviewStockRun } from "./merchant-preview-stock-status";
import type { StoreDatabaseClient } from "./store-database";

async function load(client: StoreDatabaseClient, scope: PreviewStockScope) {
  const { rows: [row] } = await client.query(`SELECT setup_profile->'olaPreviewStockSchedule' AS status
    FROM public.stores WHERE tenant_id=$1 AND id=$2`, [scope.tenantId, scope.storeId]);
  return parsePreviewStockCheckpoints(row?.status);
}

export async function readPreviewStockScheduleStatus(client: StoreDatabaseClient, scope: PreviewStockScope) {
  const status = await load(client, scope);
  const holds = await readExpiredPreviewHolds(client, scope);
  return { ...status, expiredHolds: holds.filter(hold => hold.market === "NG" || hold.square).length };
}

/** The stock scheduler already holds the store row lock before calling this. */
export async function recordPreviewStockRun(client: StoreDatabaseClient, scope: PreviewStockScope, run: PreviewStockRun) {
  const now = Date.now();
  if (run.startedAt > now || now - run.startedAt > 120_000) return false;
  const { lastRun, lastActivity } = await load(client, scope);
  const activeRun = run.checked > 0 || run.errors > 0;
  const next = { ...run, completedAt: now };
  const saveActivity = activeRun && (!lastActivity || run.startedAt > lastActivity.startedAt);
  const saveLatest = !lastRun || (run.startedAt > lastRun.startedAt &&
    (activeRun || lastRun.errors > 0 || lastRun.unresolved > 0 || run.startedAt - lastRun.startedAt >= previewStockHeartbeatMs));
  if (!saveLatest && !saveActivity) return true;
  await client.query(`UPDATE public.stores SET setup_profile=jsonb_set(setup_profile,'{olaPreviewStockSchedule}',$3::jsonb)
    WHERE tenant_id=$1 AND id=$2`, [scope.tenantId, scope.storeId, JSON.stringify({
    lastRun: saveLatest ? next : lastRun, lastActivity: saveActivity ? next : lastActivity,
  })]);
  return true;
}
