/** Small, strict time helpers. All billing times are ISO-8601 UTC strings. */

export const DAY_MS = 86_400_000;

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

/** Milliseconds for a strict ISO-8601 UTC timestamp, or null when invalid. */
export function parseInstant(value: unknown): number | null {
  if (typeof value !== "string" || !ISO.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export function toInstant(ms: number): string {
  return new Date(ms).toISOString();
}

export function addDays(iso: string, days: number): string {
  const ms = parseInstant(iso);
  if (ms === null) throw new RangeError("Invalid timestamp.");
  return toInstant(ms + days * DAY_MS);
}
