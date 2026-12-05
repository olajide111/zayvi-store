import { NextRequest, NextResponse } from "next/server";

import { callZayviAwsApi } from "@/lib/aws-api";
import { parseCjSchedule, verifyCronSecret } from "@/lib/discovery/cj-schedule";
import { CjError, cjProductToFeedItem, searchCjProducts, type FeedItem, type FetchLike } from "@/lib/discovery/live/cj";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Scheduled CJ re-import (Vercel Cron calls this with GET and "Authorization: Bearer <CRON_SECRET>").
 *
 * - Off until CRON_SECRET, ZAYVI_CJ_API_KEY and ZAYVI_CJ_SCHEDULE are all set.
 * - Looks only by default ("apply" false): it reports counts and saves nothing.
 * - With apply true it sends products to the review queue. Nothing is published,
 *   nothing is ordered from CJ and no money moves. The queue updates a product by
 *   its CJ id, so repeat runs do not create duplicates and approved products stay approved.
 * - The response carries counts only. No key, secret or product data is returned.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return noStore({ error: "The scheduled import is not switched on (CRON_SECRET is not set)." }, 503);
  if (!verifyCronSecret(request.headers.get("authorization"), secret)) return noStore({ error: "Unauthorised" }, 401);

  const apiKey = process.env.ZAYVI_CJ_API_KEY;
  if (!apiKey) return noStore({ error: "CJ Dropshipping is not connected yet." }, 503);

  const schedule = parseCjSchedule(process.env.ZAYVI_CJ_SCHEDULE, new Date());
  if (!schedule.ok) return noStore({ error: schedule.error }, 503);
  const { requests, apply, rateDate } = schedule.value;

  let found = 0;
  let importable = 0;
  let skipped = 0;
  let sent = 0;

  for (const input of requests) {
    const currency = input.market === "NG" ? "NGN" : "GBP";
    let result;
    try {
      result = await searchCjProducts(
        apiKey,
        {
          keyword: input.keyword,
          page: input.page,
          size: input.size,
          countryCode: input.stockedInMarket ? input.market : undefined,
          trendingOnly: input.trendingOnly,
          mostListedFirst: input.mostListedFirst,
        },
        fetch as unknown as FetchLike,
      );
    } catch (error) {
      const message = error instanceof CjError ? error.message : "Could not read products from CJ Dropshipping.";
      return noStore({ error: message, apply, found, importable, skipped, sent }, error instanceof CjError ? error.statusCode : 502);
    }

    const rateNote = `1 USD = ${input.usdRate} ${currency}, typed by an admin on ${rateDate} (scheduled run)`;
    const items: FeedItem[] = [];
    for (const product of result.products) {
      const mapped = cjProductToFeedItem(product, { currency, usdRate: input.usdRate, rateNote });
      if (mapped.item) items.push(mapped.item);
      else skipped += 1;
    }
    found += result.products.length;
    importable += items.length;

    if (!apply || items.length === 0) continue;

    const reference = [
      "cj-dropshipping listV2 scheduled",
      input.keyword ? `keyword=${input.keyword}` : "no keyword",
      `page=${input.page}`,
      `rate ${input.usdRate}`,
    ]
      .join(" ")
      .slice(0, 500);

    const ingest = await callZayviAwsApi("/supplier-feed/ingest", {
      method: "POST",
      body: { supplierId: input.supplierId, sourceType: "connector", sourceReference: reference, items },
    });
    if (!ingest.ok) {
      return noStore({ error: "Unable to send the CJ products to the review queue.", apply, found, importable, skipped, sent }, ingest.status || 502);
    }
    sent += items.length;
  }

  return noStore({ ok: true, apply, pages: requests.length, found, importable, skipped, sent, publishes: false });
}
