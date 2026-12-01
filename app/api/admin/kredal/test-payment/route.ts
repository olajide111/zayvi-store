import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import {
  loadActiveKredalTestConnection,
  requireKredalTestMode,
  startKredalTestCheckout,
} from "@/lib/kredal-test-checkout";
import { kredalTestReturnPath, returnedKredalOrderId } from "@/lib/kredal-test-return";
import { reconcileKredalTestPayment } from "@/lib/kredal-test-reconciliation";
import {
  cancelKredalPayment,
  getKredalPayment,
} from "@/lib/kredal-pay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function testCheckoutOrigin(request: NextRequest) {
  const host = request.headers.get("host");
  const isPreview = process.env.VERCEL_ENV === "preview";
  if (host && /^[a-z0-9][a-z0-9.-]*(?::[0-9]{1,5})?$/i.test(host)) {
    const protocol = isPreview ? "https:" : request.nextUrl.protocol;
    return `${protocol}//${host}`;
  }

  const deployment = isPreview ? process.env.VERCEL_URL : undefined;
  return deployment ? `https://${deployment}` : request.nextUrl.origin;
}

async function loadAttempt(orderId: string) {
  const result = await callZayviAwsApi(
    "/payment-attempts/kredal?orderId=" +
      encodeURIComponent(orderId)
  );

  if (!result.ok) {
    throw new Error("Unable to load the Kredal payment attempt.");
  }

  const payload = result.data as {
    attempt?: {
      providerReference?: string;
      connectionId?: string;
      status?: string;
      amount?: number;
      currency?: string;
      orderNumber?: string;
    } | null;
  };

  if (!payload.attempt?.providerReference) {
    throw new Error("No Kredal payment attempt exists for this order.");
  }

  return {
    providerReference: payload.attempt.providerReference,
    connectionId: payload.attempt.connectionId,
    status: payload.attempt.status || "",
    amount: Number(payload.attempt.amount),
    currency: payload.attempt.currency || "",
    orderNumber: payload.attempt.orderNumber || "",
  };
}

export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const orderId = returnedKredalOrderId(typeof body?.orderId === "string" ? body.orderId.trim() : null);

    if (!orderId) {
      return NextResponse.json(
        { error: "A valid Zayvi order id is required." },
        { status: 400 }
      );
    }

    const callbackUrl = new URL(kredalTestReturnPath(orderId), testCheckoutOrigin(request)).href;
    const result = await startKredalTestCheckout(orderId, callbackUrl);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 409 });
    }
    return NextResponse.json(result.checkout);
  } catch (error) {
    console.error("Kredal test payment create failed", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to create Kredal test payment.",
      },
      { status: 503 }
    );
  }
}

export async function PUT(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  try {
    requireKredalTestMode();

    const body = await request.json();
    const orderId =
      typeof body?.orderId === "string" ? body.orderId.trim() : "";

    const attempt = await loadAttempt(orderId);
    const connectionId =
      attempt.connectionId || (await loadActiveKredalTestConnection());

    const payment = await getKredalPayment(
      connectionId,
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

    const supported = new Set([
      "created",
      "pending",
      "succeeded",
      "failed",
      "cancelled",
      "expired",
      "partially_refunded",
      "refunded",
    ]);

    if (!supported.has(providerPaymentState)) {
      return NextResponse.json({
        verified: true,
        applied: false,
        providerPaymentState: providerPaymentState || "unknown",
        providerHoldState,
        payment,
        message:
          "Kredal returned a status Zayvi does not map yet; no order state was changed.",
      });
    }

    const reconciliation = await reconcileKredalTestPayment(
      orderId, payment, providerPaymentState, providerHoldState
    );

    return NextResponse.json({
      verified: true,
      ...reconciliation,
      providerPaymentState,
      providerHoldState,
      payment,
      testMode: true,
    });
  } catch (error) {
    console.error("Kredal test payment verify failed", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to verify Kredal test payment.",
      },
      { status: 503 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  try {
    requireKredalTestMode();

    const body = await request.json();
    const orderId =
      typeof body?.orderId === "string" ? body.orderId.trim() : "";

    const attempt = await loadAttempt(orderId);
    const connectionId =
      attempt.connectionId || (await loadActiveKredalTestConnection());

    await cancelKredalPayment(connectionId, attempt.providerReference);

    const payment = await getKredalPayment(
      connectionId,
      attempt.providerReference
    );

    const cancelled = payment.payment_state === "cancelled";
    const reconciliation = cancelled
      ? await reconcileKredalTestPayment(orderId, payment, "cancelled", payment.hold_state ?? null)
      : { applied: false };

    return NextResponse.json({
      cancelled,
      ...reconciliation,
      providerPaymentState: payment.payment_state || "unknown",
      providerHoldState: payment.hold_state ?? null,
      payment,
      testMode: true,
    });
  } catch (error) {
    console.error("Kredal test payment cancel failed", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to cancel Kredal test payment.",
      },
      { status: 503 }
    );
  }
}
