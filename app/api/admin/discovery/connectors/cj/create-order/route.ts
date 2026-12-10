import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { CjError, type FetchLike } from "@/lib/discovery/live/cj";
import { cleanCjCreateOrder, createCjOrder } from "@/lib/discovery/live/cj-order-create";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Creates one UNPAID order at CJ. It never pays. A real (non-sandbox) order also needs
 * `confirmReal: true`, so a stray request cannot create a real CJ order.
 */
export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);

  const apiKey = process.env.ZAYVI_CJ_API_KEY;
  if (!apiKey) return noStore({ error: "CJ Dropshipping is not connected yet. Add the CJ API key to this environment first.", configured: false }, 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStore({ error: "Send the order as JSON." }, 400);
  }
  const checked = cleanCjCreateOrder(body);
  if (!checked.ok) return noStore({ error: checked.error }, 400);
  if (checked.order.isSandbox === 0 && (body as { confirmReal?: unknown }).confirmReal !== true) {
    return noStore({ error: "Confirm that you want to create a real (unpaid) order at CJ." }, 400);
  }

  try {
    const created = await createCjOrder(apiKey, checked.order, fetch as unknown as FetchLike);
    return noStore({ created, paid: false });
  } catch (error) {
    if (error instanceof CjError) return noStore({ error: error.message }, error.statusCode);
    return noStore({ error: "Could not create the order at CJ Dropshipping." }, 502);
  }
}
