import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { CjError, checkCjWarehouseFilter, type FetchLike } from "@/lib/discovery/live/cj";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// About ten one-second-spaced calls to CJ.
export const maxDuration = 30;

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Read-only: tries several ways of asking CJ for in-country stock and reports counts. Saves nothing. */
export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);

  const apiKey = process.env.ZAYVI_CJ_API_KEY;
  if (!apiKey) return noStore({ error: "CJ Dropshipping is not connected yet.", configured: false }, 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStore({ error: "Send the search details as JSON." }, 400);
  }
  const input = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const keyword = typeof input.keyword === "string" ? input.keyword.trim().slice(0, 200) : "";
  const country = input.market === "NG" ? "NG" : "GB";

  try {
    const result = await checkCjWarehouseFilter(apiKey, { keyword: keyword || "bottle", country }, fetch as unknown as FetchLike);
    return noStore({ keyword: keyword || "bottle", country, ...result });
  } catch (error) {
    if (error instanceof CjError) return noStore({ error: error.message }, error.statusCode);
    return noStore({ error: "Could not run the CJ check." }, 502);
  }
}
