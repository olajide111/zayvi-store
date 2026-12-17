import { NextResponse } from "next/server";
import { callZayviAwsApi } from "@/lib/aws-api";
import { isMerchantPreviewRequest, squareSandboxConfigured } from "@/lib/merchant-preview-connection";
import { readCompletedSquareSandboxPayment } from "@/lib/merchant-square-preview";
import { isSquareSandboxPaymentCandidate, validSquareWebhookSignature } from "@/lib/square-webhook-signature";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const key = process.env.SQUARE_SANDBOX_WEBHOOK_SIGNATURE_KEY;
  if (!isMerchantPreviewRequest(request) || !squareSandboxConfigured() || !key) {
    return NextResponse.json({ error: "Square sandbox webhook unavailable." }, { status: 404 });
  }

  const body = Buffer.from(await request.arrayBuffer());
  if (body.length > 64 * 1024) return NextResponse.json({ error: "Event too large." }, { status: 413 });
  if (!validSquareWebhookSignature(body, request.headers.get("x-square-hmacsha256-signature"), key,
    process.env.SQUARE_SANDBOX_WEBHOOK_NOTIFICATION_URL)) {
    return NextResponse.json({ error: "Invalid event signature." }, { status: 403 });
  }

  let event;
  try {
    event = JSON.parse(body.toString("utf8"));
  } catch {
    return NextResponse.json({ error: "Invalid Square event." }, { status: 400 });
  }
  const refund = event?.data?.object?.refund;
  const isCompletedRefund = ["refund.created", "refund.updated"].includes(event?.type) &&
    refund?.status === "COMPLETED" && refund.amount_money?.currency === "GBP";
  const paymentId = isCompletedRefund ? refund.payment_id :
    isSquareSandboxPaymentCandidate(event, process.env.SQUARE_SANDBOX_LOCATION_ID) ? event.data.object.payment.id : null;
  if (!paymentId) return NextResponse.json({ received: true });

  try {
    const verified = await readCompletedSquareSandboxPayment(paymentId);
    if (isCompletedRefund && verified && !verified.refundedMinor) {
      return NextResponse.json({ error: "Square refund not visible yet." }, { status: 503 });
    }
    if (!verified) return NextResponse.json({ received: true });
    const result = await callZayviAwsApi("/payment-attempts/square/sandbox-reconcile", {
      method: "POST", body: verified,
    });
    if (!result.ok) return NextResponse.json({ error: "Square reconciliation incomplete." }, { status: 503 });
    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json({ error: "Square reconciliation incomplete." }, { status: 503 });
  }
}
