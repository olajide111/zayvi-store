import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { AllocationDraftError, ensurePrintfulDraft, type ReservedAllocation } from "@/lib/printful/allocation-draft";
import {
  PrintfulError, createPrintfulDraft, getPrintfulOrderByExternalId, getPrintfulOrderStatus, type PrintfulFetch,
} from "@/lib/printful/printful";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const noStore = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Staff action on a PAID Zayvi order, for one Printful supplier allocation.
 *  - {"action":"create"}  creates (or finds and attaches) exactly one Printful DRAFT. Never confirms or charges.
 *  - {"action":"refresh"} reads Printful's state and tracking, and records it. A failed refresh keeps the last known state.
 * Confirming and charging Printful is a separate staff approval and is not part of this route.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string; allocationId: string }> }) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);
  const { id, allocationId } = await context.params;
  if (!uuid.test(id) || !uuid.test(allocationId)) return noStore({ error: "That order or allocation was not found." }, 404);
  const token = process.env.PRINTFUL_API_TOKEN;
  if (!token) return noStore({ configured: false, error: "Printful is not connected yet. Add PRINTFUL_API_TOKEN to this environment." }, 503);

  const body = await request.json().catch(() => null) as { action?: unknown } | null;
  const action = body?.action;
  if (action !== "create" && action !== "refresh") return noStore({ error: "Send action as create or refresh." }, 400);

  const base = `/orders/${encodeURIComponent(id)}/fulfilment-plan/allocations/${encodeURIComponent(allocationId)}/printful`;
  const post = async (step: string, payload: unknown) => {
    const result = await callZayviAwsApi(`${base}/${step}`, { method: "POST", body: payload });
    if (!result.ok) {
      const message = (result.data as { error?: unknown } | null)?.error;
      throw new AllocationDraftError(typeof message === "string" ? message : "Could not save the Printful order on this allocation.", result.status || 502);
    }
    return (result.data as { printful?: unknown } | null)?.printful;
  };
  const http = fetch as unknown as PrintfulFetch;

  try {
    if (action === "create") {
      const outcome = await ensurePrintfulDraft({
        reserve: async () => await post("reserve", {}) as ReservedAllocation,
        lookup: (key) => getPrintfulOrderByExternalId(token, key, http),
        create: (input) => createPrintfulDraft(token, input, http),
        attach: (printfulOrderId, state) => post("attach", { printfulOrderId, state }),
        recordFailure: (message) => post("failure", { message }).catch(() => undefined),
      });
      return noStore({ ...outcome, confirmed: false });
    }

    const current = await post("read", {}) as { printfulOrderId: number | null };
    if (current.printfulOrderId === null) return noStore({ error: "No Printful draft exists for this allocation yet. Create the draft first." }, 409);
    try {
      const status = await getPrintfulOrderStatus(token, current.printfulOrderId, http);
      const saved = await post("status", { state: status.state, shipments: status.shipments });
      return noStore({ printful: saved, refreshed: true });
    } catch (error) {
      // Keep the last known state; only record that the refresh failed.
      await post("failure", { message: "Could not refresh from Printful. Showing the last known state." }).catch(() => undefined);
      throw error;
    }
  } catch (error) {
    if (error instanceof AllocationDraftError) return noStore({ error: error.message }, error.statusCode);
    if (error instanceof PrintfulError) return noStore({ error: error.message }, error.statusCode);
    return noStore({ error: "Could not complete the Printful action. Nothing was charged." }, 502);
  }
}
