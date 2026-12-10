import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { CjError, cjListedCount, cjProductToFeedItem, searchCjProducts, type FeedItem, type FetchLike } from "@/lib/discovery/live/cj";
import { matchReviewedCjItems, parseCjRequest, parseReviewedCjItems } from "@/lib/discovery/live/cj-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOT_CONNECTED =
  "CJ Dropshipping is not connected yet. Add the CJ API key to this environment first (see docs/team-two/source-connections.md).";

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Says whether a CJ key is present. Never returns the key. */
export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);
  return noStore({ configured: Boolean(process.env.ZAYVI_CJ_API_KEY), publishes: false });
}

/**
 * preview: ask CJ and show what would be imported. Nothing is saved.
 * import: ask CJ again on the server (the browser never supplies product data),
 * then send the items to the existing supplier-feed review queue.
 */
export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);

  const apiKey = process.env.ZAYVI_CJ_API_KEY;
  if (!apiKey) return noStore({ error: NOT_CONNECTED, configured: false }, 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStore({ error: "Send the search details as JSON." }, 400);
  }

  const parsed = parseCjRequest(body);
  if (!parsed.ok) return noStore({ error: parsed.error }, 400);
  const input = parsed.value;
  const reviewedItems = input.mode === "import"
    ? parseReviewedCjItems((body as Record<string, unknown>).reviewedItems, input.size)
    : [];
  if (!reviewedItems) return noStore({ error: "Preview CJ products and select which ones to send for review." }, 400);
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
    if (error instanceof CjError) return noStore({ error: error.message }, error.statusCode);
    return noStore({ error: "Could not read products from CJ Dropshipping." }, 502);
  }

  const rateNote = `1 USD = ${input.usdRate} ${currency}, typed by an admin on ${new Date().toISOString().slice(0, 10)}`;
  const listedById = new Map<string, number | null>();
  for (const product of result.products) {
    if (typeof product.id === "string" || typeof product.id === "number") listedById.set(String(product.id).trim(), cjListedCount(product));
  }
  const items: FeedItem[] = [];
  const skipped: Array<{ name: string; problems: string[] }> = [];
  for (const product of result.products) {
    const mapped = cjProductToFeedItem(product, { currency, usdRate: input.usdRate, rateNote });
    if (mapped.item) items.push(mapped.item);
    else skipped.push({ name: mapped.name, problems: mapped.problems });
  }

  if (input.mode === "preview") {
    return noStore({
      mode: "preview",
      configured: true,
      totalRecords: result.totalRecords,
      currency,
      rateNote,
      items: items.map((item) => ({
        externalProductId: item.externalProductId,
        name: item.name,
        category: item.category,
        imageUrl: item.imageUrl,
        originalUnitCost: item.originalUnitCost,
        unitCost: item.unitCost,
        currency: item.currency,
        stockStatus: item.stockStatus,
        externalStockQuantity: item.externalStockQuantity,
        leadTimeDays: item.leadTimeDays,
        listedCount: listedById.get(item.externalProductId) ?? null,
      })),
      skipped,
    });
  }

  const reviewed = matchReviewedCjItems(reviewedItems, items);
  if (!reviewed) {
    return noStore({ error: "CJ changed a selected product or its price. Run a fresh preview before importing." }, 409);
  }

  const reference = [
    "cj-dropshipping listV2",
    input.keyword ? `keyword=${input.keyword}` : "no keyword",
    `page=${input.page}`,
    `rate ${input.usdRate}`,
  ]
    .join(" ")
    .slice(0, 500);

  const ingest = await callZayviAwsApi("/supplier-feed/ingest", {
    method: "POST",
    body: { supplierId: input.supplierId, sourceType: "connector", sourceReference: reference, items: reviewed },
  });

  if (!ingest.ok) {
    const backend =
      ingest.data && typeof ingest.data === "object" ? (ingest.data as { error?: unknown }).error : undefined;
    return noStore(
      { error: typeof backend === "string" ? backend : "Unable to send the CJ products to the review queue." },
      ingest.status || 502,
    );
  }

  return noStore({ mode: "import", skipped, publishes: false, result: ingest.data }, 201);
}
