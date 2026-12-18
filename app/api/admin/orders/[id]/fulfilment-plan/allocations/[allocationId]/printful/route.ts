import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { isMerchantPreviewRequest } from "@/lib/merchant-preview-connection";
import { AllocationDraftError, assertPrintfulDraftItem, assertPrintfulDraftReference, ensurePrintfulDraft, type ReservedAllocation } from "@/lib/printful/allocation-draft";
import {
  PrintfulError, createPrintfulDraft, getPrintfulDraftReview, getPrintfulOrder, getPrintfulOrderByExternalId, getPrintfulOrderStatus, type PrintfulFetch,
} from "@/lib/printful/printful";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const noStore = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type RouteContext = { params: Promise<{ id: string; allocationId: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);
  if (!isMerchantPreviewRequest(request)) return noStore({ error: "Draft review is available in Preview." }, 404);
  const { id, allocationId } = await context.params;
  if (!uuid.test(id) || !uuid.test(allocationId)) return noStore({ error: "That order or allocation was not found." }, 404);
  const token = process.env.PRINTFUL_API_TOKEN;
  if (!token) return noStore({ error: "Printful is not connected." }, 503);

  const [details, linked] = await Promise.all([
    callZayviAwsApi(`/orders/${id}`),
    callZayviAwsApi(`/orders/${id}/fulfilment-plan/allocations/${allocationId}/printful/read`, { method: "POST", body: {} }),
  ]);
  if (!details.ok || !linked.ok) {
    const missing = details.status === 404 || linked.status === 404;
    return noStore({ error: missing ? "That order or allocation was not found." : "Could not verify the linked allocation. Try again." }, missing ? 404 : 502);
  }
  const order = (details.data as { order?: { id: string; orderNumber: string; source: string; marketCode: string } } | null)?.order;
  if (order?.id !== id || order.source !== "preview" || order.marketCode !== "GB" || !order.orderNumber) {
    return noStore({ error: "A UK Preview order is required." }, 404);
  }
  const allocation = (linked.data as { printful?: Pick<ReservedAllocation, "printfulOrderId" | "externalKey"> } | null)?.printful;
  if (!allocation?.printfulOrderId || !allocation.externalKey) return noStore({ error: "There is no linked Printful draft to review." }, 404);

  try {
    const review = await getPrintfulDraftReview(token, allocation.printfulOrderId, [order.orderNumber, allocation.externalKey], fetch);
    return noStore({ review });
  } catch (error) {
    if (error instanceof PrintfulError && error.statusCode === 409) return noStore({ error: error.message }, 409);
    return noStore({ error: "Could not read the linked draft from Printful. Try again." }, 502);
  }
}

/**
 * Staff action on a PAID Zayvi order, for one Printful supplier allocation.
 *  - {"action":"create"}  creates (or finds and attaches) exactly one Printful DRAFT. Never confirms or charges.
 *  - {"action":"attach","printfulOrderId":123} links a matching Preview draft already at Printful.
 *  - {"action":"refresh"} reads Printful's state and tracking, and records it. A failed refresh keeps the last known state.
 * Confirming and charging Printful is a separate staff approval and is not part of this route.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);
  const { id, allocationId } = await context.params;
  if (!uuid.test(id) || !uuid.test(allocationId)) return noStore({ error: "That order or allocation was not found." }, 404);
  const token = process.env.PRINTFUL_API_TOKEN;
  if (!token) return noStore({ configured: false, error: "Printful is not connected yet. Add PRINTFUL_API_TOKEN to this environment." }, 503);

  const body = await request.json().catch(() => null) as { action?: unknown; printfulOrderId?: unknown } | null;
  const action = body?.action;
  if (action !== "create" && action !== "refresh" && action !== "attach") {
    return noStore({ error: "Choose create, attach or refresh." }, 400);
  }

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
    if (action === "attach") {
      if (!isMerchantPreviewRequest(request)) return noStore({ error: "Draft linking is available in Preview." }, 404);
      if (request.headers.get("origin") !== request.nextUrl.origin) return noStore({ error: "Invalid request origin." }, 403);
      const number = body?.printfulOrderId;
      if (typeof number !== "number" || !Number.isSafeInteger(number) || number < 1) {
        return noStore({ error: "Enter a valid Printful draft ID." }, 400);
      }

      const details = await callZayviAwsApi(`/orders/${encodeURIComponent(id)}`);
      const order = details.ok ? (details.data as { order?: {
        id: string; orderNumber: string; source: string; marketCode: string; paymentStatus: string;
      } } | null)?.order : null;
      if (order?.id !== id || order.source !== "preview" || order.marketCode !== "GB" || order.paymentStatus !== "paid") {
        return noStore({ error: "A paid UK Preview order is required." }, 409);
      }

      const draft = await getPrintfulOrder(token, number, http);
      if (draft.id !== number) return noStore({ error: "Printful returned a different order ID." }, 409);
      assertPrintfulDraftReference(draft, order.orderNumber);

      const reserved = await post("reserve", {}) as ReservedAllocation;
      if (reserved.printfulOrderId !== null) {
        if (reserved.printfulOrderId === number) return noStore({ printfulOrderId: number, state: "draft", linked: true });
        return noStore({ error: "A different Printful order is already linked to this allocation." }, 409);
      }
      if (reserved.leaseHeld) return noStore({ error: "Another Printful action is in progress. Refresh and try again." }, 409);

      try {
        assertPrintfulDraftItem(draft, reserved);
        await post("attach", { printfulOrderId: number, state: "draft" });
      } catch (error) {
        await post("failure", { message: "Could not link the existing Printful draft. Review its details and try again." }).catch(() => undefined);
        throw error;
      }
      return noStore({ printfulOrderId: number, state: "draft", linked: true });
    }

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
