import { NextRequest, NextResponse } from "next/server";
import { callZayviAwsApi } from "@/lib/aws-api";
import {
  previewBuyerDraftCookie,
  previewBuyerDraftKey,
  readPreviewBuyerDraft,
} from "@/lib/preview-buyer-draft";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const headers = { "cache-control": "no-store" };
  const key = previewBuyerDraftKey(request);

  const token = request.cookies.get(previewBuyerDraftCookie)?.value;
  const orderId = key && token ? readPreviewBuyerDraft(token, key) : null;
  if (!orderId) {
    return NextResponse.json({ error: "Preview order is unavailable." }, { status: 404, headers });
  }

  const result = await callZayviAwsApi("/orders/" + encodeURIComponent(orderId));
  if (!result.ok && result.status !== 404) {
    return NextResponse.json({ error: "Could not check this Preview order." }, { status: 503, headers });
  }

  const order = result.ok ? (result.data as { order?: {
    id?: string;
    orderNumber?: string;
    marketCode?: string;
    currency?: string;
    source?: string;
    orderStatus?: string;
    paymentStatus?: string;
  } } | null)?.order : undefined;

  if (order?.id !== orderId || order.source !== "preview" ||
      order.marketCode !== "NG" || order.currency !== "NGN") {
    return NextResponse.json({ error: "Preview order is unavailable." }, { status: 404, headers });
  }

  return NextResponse.json({
    orderNumber: order.orderNumber,
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    testMode: true,
  }, { headers });
}
