/**
 * Search interest from a Google Trends CSV the owner downloads herself (free, no account, no API key).
 * It shows whether people are searching for a product more or less over time. It is NOT a sales
 * figure, so it never feeds the Demand factor; it is shown beside the ranking as its own column.
 */
export type InterestPoint = { date: string; value: number };
export type SearchInterest = { term: string; points: InterestPoint[] };
export type InterestSummary = {
  weeks: number;
  recent: number;
  earlier: number | null;
  changePercent: number | null;
  direction: "rising" | "steady" | "falling" | "unknown";
};

export const SEARCH_INTEREST_STORAGE_KEY = "zayvi.admin.searchInterest.v1";
const MAX_TERMS = 50;

export type ParsedInterest = { ok: true; interest: SearchInterest } | { ok: false; error: string };

function splitLine(line: string): string[] {
  return line.split(",").map((part) => part.trim().replace(/^"|"$/g, ""));
}

/** Reads the CSV from Google Trends "Interest over time" (Week/Month/Day, term). */
export function parseTrendsCsv(text: string, termOverride?: string): ParsedInterest {
  const lines = String(text ?? "").replace(/^﻿/, "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const headerIndex = lines.findIndex((line) => /^(week|day|month|time)\s*,/i.test(line));
  if (headerIndex === -1) return { ok: false, error: "This does not look like a Google Trends file. Download \"Interest over time\" as CSV and paste all of it." };
  const header = splitLine(lines[headerIndex]);
  const headerTerm = (header[1] ?? "").replace(/:\s*\(.*\)\s*$/, "").replace(/:\s*[^:]*$/, "").trim();
  const term = (termOverride?.trim() || headerTerm).trim().toLowerCase();
  if (!term) return { ok: false, error: "Type the product word this file is for." };
  const points: InterestPoint[] = [];
  for (const line of lines.slice(headerIndex + 1)) {
    const [date, raw] = splitLine(line);
    if (!/^\d{4}-\d{2}-\d{2}/.test(date ?? "")) continue;
    const value = raw === "<1" ? 0.5 : Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > 100) continue;
    points.push({ date: date.slice(0, 10), value });
  }
  if (points.length < 8) return { ok: false, error: "Need at least 8 weeks of data. Pick \"Past 12 months\" in Google Trends." };
  return { ok: true, interest: { term: term.slice(0, 60), points: points.slice(-260) } };
}

const avg = (values: number[]) => values.reduce((total, value) => total + value, 0) / values.length;

/** Last 4 points against the 4 points before them. Within 15% counts as steady. */
export function summariseInterest(points: InterestPoint[]): InterestSummary {
  if (points.length < 8) return { weeks: points.length, recent: points.length ? avg(points.slice(-4).map((p) => p.value)) : 0, earlier: null, changePercent: null, direction: "unknown" };
  const recent = avg(points.slice(-4).map((p) => p.value));
  const earlier = avg(points.slice(-8, -4).map((p) => p.value));
  if (earlier < 1) return { weeks: points.length, recent, earlier, changePercent: null, direction: recent >= 5 ? "rising" : "steady" };
  const changePercent = ((recent - earlier) / earlier) * 100;
  const direction = changePercent > 15 ? "rising" : changePercent < -15 ? "falling" : "steady";
  return { weeks: points.length, recent, earlier, changePercent, direction };
}

/** First saved term whose every word appears in the product name. Longest term wins. */
export function interestForProduct(name: string, saved: SearchInterest[]): SearchInterest | null {
  const text = String(name ?? "").toLowerCase();
  const hits = saved.filter((entry) => entry.term.split(/\s+/).every((word) => word && text.includes(word)));
  hits.sort((a, b) => b.term.length - a.term.length);
  return hits[0] ?? null;
}

export function parseSavedInterest(raw: unknown): SearchInterest[] {
  if (!Array.isArray(raw)) return [];
  const out: SearchInterest[] = [];
  for (const item of raw.slice(0, MAX_TERMS)) {
    if (!item || typeof item.term !== "string" || !Array.isArray(item.points)) continue;
    const points = item.points
      .filter((p: unknown): p is InterestPoint => !!p && typeof (p as InterestPoint).date === "string" && typeof (p as InterestPoint).value === "number" && Number.isFinite((p as InterestPoint).value))
      .slice(-260);
    if (points.length) out.push({ term: item.term.slice(0, 60).toLowerCase(), points });
  }
  return out;
}
