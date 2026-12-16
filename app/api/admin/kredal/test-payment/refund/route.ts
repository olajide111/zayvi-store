import { NextRequest, NextResponse } from "next/server";

import { refundRecordId } from "@/lib/kredal-test-refund";
import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { reconcileKredalTestPayment } from "@/lib/kredal-test-reconciliation";
import {
  getKredalPayment,
  refundKredalPayment,
  type KredalPayment,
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

    const result = await callZayviAwsApi(
      "/payment-attempts/kredal?orderId=" +
        encodeURIComponent(orderId)
    );

    if (!result.ok) {
      throw new Error("Unable to load the Kredal payment attempt.");
    }

    const attempt = (result.data as {
      attempt?: {
        id?: string;
        providerReference?: string;
        connectionId?: string;
        currency?: string;
        status?: string;
      } | null;
    }).attempt;

    if (!attempt?.id || !attempt.providerReference || !attempt.connectionId ||
        attempt.currency !== "NGN" || !["captured", "partially_refunded", "refunded"].includes(attempt.status ?? "")) {
      return NextResponse.json({ error: "A refundable Kredal NGN payment attempt was not found." }, { status: 409 });
    }

    const { id: attemptId, providerReference, connectionId } = attempt;
    const reserveOrVerify = (payment: KredalPayment) => callZayviAwsApi("/payment-attempts/kredal/refund-reservation", {
      method: "POST",
      body: { orderId, attemptId, returnId, payment },
    });
    const unavailable = (result: Awaited<ReturnType<typeof reserveOrVerify>>) =>
      NextResponse.json({
        error: result.status === 409 && typeof (result.data as { error?: unknown } | null)?.error === "string"
          ? (result.data as { error: string }).error
          : "Zayvi could not verify or reserve the refundable balance.",
      }, { status: result.status === 409 ? 409 : 503 });

    let payment = await getKredalPayment(connectionId, providerReference);
    const reserved = await reserveOrVerify(payment);
    if (!reserved.ok) return unavailable(reserved);

    const reservation = reserved.data as { state?: string; amountMinor?: number; idempotencyKey?: string; retryAllowed?: boolean } | null;
    let replay = reservation?.state === "confirmed";
    if ((reservation?.state === "reserved" || (reservation?.state === "pending" && reservation.retryAllowed)) &&
        typeof reservation.amountMinor === "number" && Number.isSafeInteger(reservation.amountMinor) &&
        reservation.amountMinor > 0 && typeof reservation.idempotencyKey === "string") {
      const providerRefund = await refundKredalPayment({
        connectionId,
        idOrReference: providerReference,
        idempotencyKey: reservation.idempotencyKey,
        amountMinor: reservation.amountMinor,
      });
      replay = providerRefund?.idempotent_replay === true;
      payment = await getKredalPayment(connectionId, providerReference);
      const verified = await reserveOrVerify(payment);
      if (!verified.ok) return unavailable(verified);
      if ((verified.data as { state?: string } | null)?.state !== "confirmed") {
        return NextResponse.json({ error: "Kredal has not confirmed the reserved refund. Check this same request again to verify it." }, { status: 409 });
      }
    } else if (!replay) {
      return NextResponse.json({ error: "Kredal has not reconciled the reserved refund. Check this same request again for its outcome." }, { status: 409 });
    }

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
      idempotentReplay: replay,
      ...reconciliation,
      providerPaymentState: providerPaymentState || "unknown",
      providerHoldState,
      payment,
      testMode: true,
    });
  } catch (error) {
    console.error("Kredal test refund failed", error instanceof Error ? error.name : "Unknown error");
    return NextResponse.json(
      {
        error: "Unable to verify the Kredal test refund. Check the same request to see its current outcome.",
      },
      { status: 503 }
    );
  }
}
