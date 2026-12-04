export type InterestTotal = { market: string; total: number };
export type InterestRow = { market: string; email: string; createdAt: string };
export type StorefrontInterestOverview = { totals: InterestTotal[]; latest: InterestRow[] };

/** Accepts only the shape the Lambda returns; anything else becomes null so the page shows its empty state. */
export function parseInterestOverview(value: unknown): StorefrontInterestOverview | null {
  if (!value || typeof value !== "object") return null;
  const { totals, latest } = value as { totals?: unknown; latest?: unknown };
  if (!Array.isArray(totals) || !Array.isArray(latest)) return null;
  const cleanTotals: InterestTotal[] = [];
  for (const row of totals) {
    const r = row as Record<string, unknown>;
    if (typeof r?.market === "string" && typeof r.total === "number" && Number.isFinite(r.total)) {
      cleanTotals.push({ market: r.market, total: r.total });
    }
  }
  const cleanLatest: InterestRow[] = [];
  for (const row of latest) {
    const r = row as Record<string, unknown>;
    if (typeof r?.market === "string" && typeof r.email === "string" && typeof r.createdAt === "string") {
      cleanLatest.push({ market: r.market, email: r.email, createdAt: r.createdAt });
    }
  }
  return { totals: cleanTotals, latest: cleanLatest };
}

/** A spreadsheet treats a cell starting with = + - @ as a formula, so those get a leading apostrophe. */
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
  return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

export function interestToCsv(rows: InterestRow[]): string {
  const lines = ["market,email,signed_up_at"];
  for (const row of rows) lines.push([row.market, row.email, row.createdAt].map(csvCell).join(","));
  return lines.join("\r\n") + "\r\n";
}
