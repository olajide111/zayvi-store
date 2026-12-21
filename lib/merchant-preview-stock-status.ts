export const previewStockHeartbeatMs = 2 * 60_000;
export const previewStockStatusOverdueMs = 5 * 60_000;

export type PreviewStockRun = {
  startedAt: number;
  checked: number;
  released: number;
  recorded: number;
  unresolved: number;
  errors: number;
};

export type PreviewStockCheckpoint = PreviewStockRun & { completedAt: number };
type PreviewStockCheckpoints = { lastRun: PreviewStockCheckpoint | null; lastActivity: PreviewStockCheckpoint | null };
export type PreviewStockScheduleStatus = PreviewStockCheckpoints & { expiredHolds: number };

const record = (value: unknown) => value && typeof value === "object" && !Array.isArray(value)
  ? value as Record<string, unknown> : null;
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isTime = (value: unknown): value is number => isCount(value) && value > 0 && value <= 8_640_000_000_000_000;

export function parsePreviewStockRun(value: unknown): PreviewStockRun | null {
  const row = record(value);
  if (!row) return null;
  const { startedAt, checked, released, recorded, unresolved, errors } = row;
  if (!isTime(startedAt) || !isCount(checked) || checked > 6 || !isCount(released) || !isCount(recorded) ||
      !isCount(unresolved) || !isCount(errors) ||
      !(released + recorded + unresolved + errors === checked || (checked === 0 && released + recorded + unresolved === 0 && errors === 1))) return null;
  return { startedAt, checked, released, recorded, unresolved, errors };
}

function parseCheckpoint(value: unknown): PreviewStockCheckpoint | null {
  const run = parsePreviewStockRun(value);
  const completedAt = record(value)?.completedAt;
  return run && isTime(completedAt) && completedAt >= run.startedAt ? { ...run, completedAt } : null;
}

export function parsePreviewStockCheckpoints(value: unknown): PreviewStockCheckpoints {
  const row = record(value);
  return { lastRun: parseCheckpoint(row?.lastRun), lastActivity: parseCheckpoint(row?.lastActivity) };
}

export function parsePreviewStockScheduleStatus(value: unknown): PreviewStockScheduleStatus | null {
  const row = record(value);
  if (!row || !isCount(row.expiredHolds)) return null;
  return { ...parsePreviewStockCheckpoints(row), expiredHolds: row.expiredHolds };
}
