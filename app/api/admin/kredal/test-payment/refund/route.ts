import { NextRequest, NextResponse } from "next/server";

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

const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  try {
    requireTestMode();

    const body = await request.json();
    const orderId =
      typeof body?.orderId === "string" ? body.orderId.trim() : "";
    let requestedAmountMinor =
      body?.amountMinor === undefined || body?.amountMinor === null
        ? undefined
        : Number(body.amountMinor);

    if (!uuidPattern.test(orderId)) {
      return NextResponse.json(
        { error: "A valid Zayvi order id is required." },
        { status: 400 }
      );
    }

    const rawReturnId = body?.returnId;
    const returnId = typeof rawReturnId === "string" ? rawReturnId.trim().toLowerCase() : "";
    if (rawReturnId !== undefined) {
      if (!uuidPattern.test(returnId) || requestedAmountMinor !== undefined) {
        return NextResponse.json({ error: "A return refund requires a return ID and uses the saved return amount." }, { status: 400 });
      }
      const returnResult = await callZayviAwsApi("/returns/" + encodeURIComponent(returnId));
      if (!returnResult.ok) {
        return NextResponse.json({ error: "Unable to load the return." }, { status: returnResult.status || 502 });
      }
      const { return: entry } = returnResult.data as { return?: {
        id: string; orderId: string; orderSource: string; marketCode: string; currency: string;
        status: string; refundStatus: string; providerRefundReference?: string | null; requestedRefundAmount: number;
      } };
      if (!entry || entry.id !== returnId || entry.orderId !== orderId.toLowerCase() ||
          entry.orderSource !== "preview" || entry.marketCode !== "NG" || entry.currency !== "NGN" ||
          !["approved", "received"].includes(entry.status) || entry.refundStatus !== "pending_provider" ||
          entry.providerRefundReference) {
        return NextResponse.json({ error: "This return cannot request a Kredal test refund." }, { status: 409 });
      }
      requestedAmountMinor = Math.round(entry.requestedRefundAmount * 100);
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
      } | null;
    }).attempt;

    if (
      !attempt?.providerReference ||
      !attempt.connectionId ||
      attempt.currency !== "NGN"
    ) {
      throw new Error("A refundable Kredal NGN payment attempt was not found.");
    }

    const totalMinor = Math.round(Number(attempt.amount) * 100);

    if (
      requestedAmountMinor !== undefined &&
      (!Number.isSafeInteger(requestedAmountMinor) ||
        requestedAmountMinor <= 0 ||
        !Number.isSafeInteger(totalMinor) || requestedAmountMinor > totalMinor)
    ) {
      return NextResponse.json(
        { error: "Refund amount is invalid." },
        { status: 400 }
      );
    }

    // Each approved return represents one operation, even when amounts are identical.
    const idempotencyKey = returnId
      ? "kredal-return-" + returnId.replaceAll("-", "")
      : "kredal-refund-" + orderId.replaceAll("-", "") + "-" + String(requestedAmountMinor ?? totalMinor);

    await refundKredalPayment({
      connectionId: attempt.connectionId,
      idOrReference: attempt.providerReference,
      idempotencyKey,
      amountMinor: requestedAmountMinor,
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
      ...(returnId ? { returnId } : {}),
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
