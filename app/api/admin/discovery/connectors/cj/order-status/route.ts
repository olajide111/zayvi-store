import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { CjError, type FetchLike } from "@/lib/discovery/live/cj";
import { cleanCjOrderId, getCjOrderStatus } from "@/lib/discovery/live/cj-order-status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Read-only: asks CJ for one order's status and tracking. Creates, pays and changes nothing. */
export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);

  const apiKey = process.env.ZAYVI_CJ_API_KEY;
  if (!apiKey) return noStore({ error: "CJ Dropshipping is not connected yet. Add the CJ API key to this environment first.", configured: false }, 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStore({ error: "Send the CJ order number as JSON." }, 400);
  }
  const orderId = cleanCjOrderId(body && typeof body === "object" ? (body as Record<string, unknown>).orderId : undefined);
  if (!orderId) return noStore({ error: "Type the CJ order number (letters, numbers, - and _ only)." }, 400);

  try {
    const status = await getCjOrderStatus(apiKey, orderId, fetch as unknown as FetchLike);
    return noStore({ status });
  } catch (error) {
    if (error instanceof CjError) return noStore({ error: error.message }, error.statusCode);
    return noStore({ error: "Could not read the order from CJ Dropshipping." }, 502);
  }
}
