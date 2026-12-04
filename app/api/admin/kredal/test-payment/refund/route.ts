import { NextRequest, NextResponse } from "next/server";

import { refundRecordId, resolveKredalReturnRefund } from "@/lib/kredal-test-refund";
import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { reconcileKredalTestPayment } from "@/lib/kredal-test-reconciliation";
import {
  getKredalPayment,
  refundKredalPayment,
} from "@/lib/kredal-pay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function requireTestMode() {
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("Kredal test refunds are disabled in production.");
  }

  if (process.env.KREDAL_MODE !== "test") {
    throw new Error("KREDAL_MODE must be set to test.");
  }
}

export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  try {
    requireTestMode();

    const body = await request.json().catch(() => null);
    const orderId = refundRecordId(body?.orderId);
    const returnId = refundRecordId(body?.returnId);
    if (!orderId || (body?.returnId !== undefined && !returnId) || body?.amountMinor != null) {
      return NextResponse.json(
        { error: "Supply a valid order ID. For a partial refund, request it from an approved return." },
        { status: 400 }
      );
    }

    let returnRefund: ReturnType<typeof resolveKredalReturnRefund> = null;
    if (returnId) {
      const result = await callZayviAwsApi("/returns/" + encodeURIComponent(returnId));
      if (!result.ok) {
        return NextResponse.json({ error: "Could not load the Zayvi return." }, { status: result.status === 404 ? 404 : 503 });
      }
      returnRefund = resolveKredalReturnRefund((result.data as { return?: unknown } | null)?.return, returnId, orderId);
      if (!returnRefund) {
        return NextResponse.json({ error: "This return is not eligible for a Kredal test refund." }, { status: 409 });
      }
    }

    const result = await callZayviAwsApi(
      "/payment-attempts/kredal?orderId=" +
        encodeURIComponent(orderId)
    );

    if (!result.ok) {
      throw new Error("Unable to load the Kredal payment attempt.");
    }

    const attempt = (result.data as {
      attempt?: {
        providerReference?: string;
        connectionId?: string;
        amount?: number;
        currency?: string;
        status?: string;
      } | null;
    }).attempt;

    if (
      !attempt?.providerReference ||
      !attempt.connectionId ||
      attempt.currency !== "NGN" ||
      (returnId && !["captured", "partially_refunded", "refunded"].includes(attempt.status ?? ""))
    ) {
      throw new Error("A refundable Kredal NGN payment attempt was not found.");
    }

    const totalMinor = Math.round(Number(attempt.amount) * 100);

    if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0 || (returnRefund && returnRefund.amountMinor > totalMinor)) {
      return NextResponse.json({ error: "Refund amount is invalid." }, { status: 400 });
    }

    const providerRefund = await refundKredalPayment({
      connectionId: attempt.connectionId,
      idOrReference: attempt.providerReference,
      // Preserve the full-refund key for any orders already tested before this change.
      idempotencyKey: returnRefund?.idempotencyKey ?? `kredal-refund-${orderId.replaceAll("-", "")}-${totalMinor}`,
      amountMinor: returnRefund?.amountMinor,
    });

    const payment = await getKredalPayment(
      attempt.connectionId,
      attempt.providerReference
    );

    const providerPaymentState =
      typeof payment.payment_state === "string"
        ? payment.payment_state.trim().toLowerCase()
        : "";
    const providerHoldState =
      typeof payment.hold_state === "string"
        ? payment.hold_state.trim().toLowerCase()
        : null;

    const reconciliation = ["refunded", "partially_refunded"].includes(providerPaymentState)
      ? await reconcileKredalTestPayment(orderId, payment, providerPaymentState, providerHoldState)
      : { applied: false };

    return NextResponse.json({
      refundRequested: true,
      returnId,
      idempotentReplay: providerRefund?.idempotent_replay === true,
      ...reconciliation,
      providerPaymentState: providerPaymentState || "unknown",
      providerHoldState,
      payment,
      testMode: true,
    });
  } catch (error) {
    console.error("Kredal test refund failed", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to refund Kredal test payment.",
      },
      { status: 503 }
    );
  }
}
