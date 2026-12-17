import { NextRequest, NextResponse } from "next/server";
import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { isMerchantPreviewRequest, squareSandboxConfigured } from "@/lib/merchant-preview-connection";
import { readCompletedSquareSandboxPayment } from "@/lib/merchant-square-preview";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!isMerchantPreviewRequest(request) || !squareSandboxConfigured()) {
    return NextResponse.json({ error: "Square Sandbox reconciliation is unavailable." }, { status: 404 });
  }
  if (!hasAdminSession(request)) return NextResponse.json({ error: "Unauthorised." }, { status: 401 });
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const { orderId } = await request.json().catch(() => ({})) ?? {};
  if (typeof orderId !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(orderId)) {
    return NextResponse.json({ error: "A valid Zayvi order ID is required." }, { status: 400 });
  }

  try {
    const details = await callZayviAwsApi("/orders/" + orderId);
    const order = details.ok ? (details.data as { order?: {
      id: string; source: string; marketCode: string; currency: string; orderNumber: string;
      paymentAttempt?: { provider: string; providerReference?: string | null };
    } } | null)?.order : null;
    if (order?.id !== orderId || order.source !== "preview" || order.marketCode !== "GB" || order.currency !== "GBP" ||
        order.paymentAttempt?.provider !== "square" || !order.paymentAttempt.providerReference) {
      return NextResponse.json({ error: "A UK Preview Square payment could not be found for this order." }, { status: 404 });
    }

    const evidence = await readCompletedSquareSandboxPayment(order.paymentAttempt.providerReference);
    if (!evidence?.refundedMinor) {
      return NextResponse.json({ error: "Square Sandbox has not confirmed a refund for this payment." }, { status: 409 });
    }
    const result = await callZayviAwsApi("/payment-attempts/square/sandbox-reconcile", {
      method: "POST", body: { ...evidence, orderNumber: order.orderNumber },
    });
    if (!result.ok || (result.data as { recorded?: unknown } | null)?.recorded !== true) {
      return NextResponse.json({ error: "The verified Square refund could not be reconciled." }, { status: 503 });
    }

    return NextResponse.json({ reconciled: true });
  } catch {
    return NextResponse.json({ error: "Square Sandbox refund reconciliation is temporarily unavailable." }, { status: 503 });
  }
}
