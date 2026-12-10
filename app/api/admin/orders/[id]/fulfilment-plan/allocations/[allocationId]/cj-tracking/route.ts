import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { CjError, type FetchLike } from "@/lib/discovery/live/cj";
import { cleanCjOrderId, getCjOrderStatus, trackingObservation } from "@/lib/discovery/live/cj-order-status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const noStore = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Saves a CJ order number on a supplier allocation, with its tracking when CJ says it has shipped.
 * CJ is asked first (read only), so a mistyped order number is never saved, and the tracking comes from
 * CJ's answer, not from the browser. Nothing is created, paid or dispatched, and no customer is contacted.
 * Dispatching still needs the admin to press the dispatch button.
 */
export async function PUT(request: NextRequest, context: { params: Promise<{ id: string; allocationId: string }> }) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);
  const { id, allocationId } = await context.params;
  if (!uuid.test(id) || !uuid.test(allocationId)) return noStore({ error: "That order or allocation was not found." }, 404);

  const apiKey = process.env.ZAYVI_CJ_API_KEY;
  if (!apiKey) return noStore({ error: "CJ Dropshipping is not connected yet. Add the CJ API key to this environment first.", configured: false }, 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStore({ error: "Send the CJ order number as JSON." }, 400);
  }
  const cjOrderId = cleanCjOrderId(body && typeof body === "object" ? (body as Record<string, unknown>).cjOrderId : undefined);
  if (!cjOrderId) return noStore({ error: "Enter the CJ order number, using letters, digits, - or _ only." }, 400);

  let status;
  try {
    status = await getCjOrderStatus(apiKey, cjOrderId, fetch as unknown as FetchLike);
  } catch (error) {
    if (error instanceof CjError) return noStore({ error: error.message }, error.statusCode);
    return noStore({ error: "Could not read the order from CJ Dropshipping." }, 502);
  }

  const observation = trackingObservation(status);
  const saved = await callZayviAwsApi(
    `/orders/${encodeURIComponent(id)}/fulfilment-plan/allocations/${encodeURIComponent(allocationId)}/cj-tracking`,
    { method: "PUT", body: { cjOrderId, ...(observation ? { observation } : {}) } },
  );
  if (!saved.ok) {
    const backend = saved.data && typeof saved.data === "object" ? (saved.data as { error?: unknown }).error : undefined;
    return noStore({ error: typeof backend === "string" ? backend : "Could not save the CJ order on this allocation." }, saved.status || 502);
  }
  return noStore({ status, tracking: (saved.data as { tracking?: unknown } | null)?.tracking ?? null, trackingRecorded: observation !== null });
}
