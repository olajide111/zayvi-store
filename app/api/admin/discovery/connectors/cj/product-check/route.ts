import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { recordCjCostObservations } from "@/lib/discovery/live/cj-cost-record";
import { CjError, type FetchLike } from "@/lib/discovery/live/cj";
import { checkCjProducts, cleanCjProductId } from "@/lib/discovery/live/cj-product-check";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** One token call plus up to MAX_IDS product calls, one second apart. */
export const maxDuration = 30;

const MAX_IDS = 8;

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Asks CJ for the current price and stock of up to 8 products. Changes nothing at CJ and nothing in the
 * catalogue. When the caller asks (recordCosts), the prices CJ returned are saved as the latest CJ cost
 * on the matching approved products, so later checks can compare dollars with dollars.
 */
export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);

  const apiKey = process.env.ZAYVI_CJ_API_KEY;
  if (!apiKey) return noStore({ error: "CJ Dropshipping is not connected yet. Add the CJ API key to this environment first.", configured: false }, 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStore({ error: "Send the product ids as JSON." }, 400);
  }
  const raw = body && typeof body === "object" ? (body as Record<string, unknown>).externalProductIds : undefined;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_IDS) {
    return noStore({ error: `Send between 1 and ${MAX_IDS} product ids at a time.` }, 400);
  }
  const ids: string[] = [];
  for (const value of raw) {
    const id = cleanCjProductId(value);
    if (!id) return noStore({ error: "One of the product ids is not valid." }, 400);
    if (!ids.includes(id)) ids.push(id);
  }

  try {
    const results = await checkCjProducts(apiKey, ids, fetch as unknown as FetchLike);
    const recordCosts = (body as Record<string, unknown>).recordCosts === true;
    const costsRecorded = recordCosts
      ? await recordCjCostObservations((path, payload) => callZayviAwsApi(path, { method: "POST", body: payload }), results)
      : null;
    return noStore({ results, costsRecorded });
  } catch (error) {
    if (error instanceof CjError) return noStore({ error: error.message }, error.statusCode);
    return noStore({ error: "Could not read the products from CJ Dropshipping." }, 502);
  }
}
