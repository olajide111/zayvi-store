import { createHash, timingSafeEqual } from "node:crypto";

import { parseCjRequest, type CjRequest } from "@/lib/discovery/live/cj-request";

/**
 * Settings for the scheduled CJ re-import. Pure, so it can be tested without a server.
 *
 * The owner keeps these in one environment value (ZAYVI_CJ_SCHEDULE, JSON) so no
 * database change is needed. The run only ever sends products to the review
 * queue. It never publishes, never orders from CJ and never spends money.
 *
 * Example:
 * {"keyword":"water bottle","market":"GB","usdRate":0.79,"rateDate":"2026-12-05",
 *  "supplierId":"<verified supplier uuid>","size":20,"pages":2,"apply":false}
 */

export const MAX_SCHEDULED_PAGES = 3;
/** A typed exchange rate older than this is refused, so prices cannot drift unnoticed. */
export const MAX_RATE_AGE_DAYS = 14;

export type CjSchedule = {
  /** One request per page. All use the same mode. */
  requests: CjRequest[];
  /** false = look only and report counts (default). true = send to the review queue. */
  apply: boolean;
  rateDate: string;
};

export type CjScheduleResult = { ok: true; value: CjSchedule } | { ok: false; error: string };

const DAY_MS = 24 * 60 * 60 * 1000;

export function parseCjSchedule(raw: string | undefined, now: Date): CjScheduleResult {
  if (!raw || !raw.trim()) return { ok: false, error: "No CJ schedule is set (ZAYVI_CJ_SCHEDULE)." };

  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return { ok: false, error: "ZAYVI_CJ_SCHEDULE is not valid JSON." };
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "ZAYVI_CJ_SCHEDULE must be a JSON object." };
  }
  const settings = input as Record<string, unknown>;

  const apply = settings.apply === true;

  const rateDate = typeof settings.rateDate === "string" ? settings.rateDate : "";
  const rateTime = /^\d{4}-\d{2}-\d{2}$/.test(rateDate) ? Date.parse(`${rateDate}T00:00:00Z`) : Number.NaN;
  if (!Number.isFinite(rateTime)) {
    return { ok: false, error: "Add rateDate (YYYY-MM-DD): the day you typed the exchange rate." };
  }
  const ageDays = (now.getTime() - rateTime) / DAY_MS;
  if (ageDays > MAX_RATE_AGE_DAYS) {
    return { ok: false, error: `The exchange rate is more than ${MAX_RATE_AGE_DAYS} days old. Update usdRate and rateDate.` };
  }
  if (ageDays < -1) return { ok: false, error: "rateDate is in the future." };

  const pagesRaw = settings.pages === undefined ? 1 : Number(settings.pages);
  if (!Number.isInteger(pagesRaw) || pagesRaw < 1 || pagesRaw > MAX_SCHEDULED_PAGES) {
    return { ok: false, error: `pages must be a whole number from 1 to ${MAX_SCHEDULED_PAGES}.` };
  }

  const requests: CjRequest[] = [];
  for (let page = 1; page <= pagesRaw; page += 1) {
    const parsed = parseCjRequest({ ...settings, mode: apply ? "import" : "preview", page });
    if (!parsed.ok) return { ok: false, error: parsed.error };
    requests.push(parsed.value);
  }
  return { ok: true, value: { requests, apply, rateDate } };
}

/** Constant-time check of "Authorization: Bearer <secret>". An empty secret never matches. */
export function verifyCronSecret(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || !authorization) return false;
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  const given = createHash("sha256").update(authorization).digest();
  return timingSafeEqual(expected, given);
}
