import { NextRequest, NextResponse } from "next/server";
import { callZayviAwsApi } from "@/lib/aws-api";
import {
  previewBuyerDraftCookie,
  previewBuyerDraftKey,
  previewReceipt,
  readPreviewBuyerDraft,
} from "@/lib/preview-buyer-draft";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const headers = { "cache-control": "no-store" };
  const requestedMarket = request.nextUrl.searchParams.get("market");
  if (requestedMarket !== null && requestedMarket !== "GB" && requestedMarket !== "NG") {
    return NextResponse.json({ error: "Preview order is unavailable." }, { status: 404, headers });
  }
  const market = requestedMarket ?? "NG";
  const key = previewBuyerDraftKey(request, process.env, market);

  const token = request.cookies.get(previewBuyerDraftCookie)?.value;
  const orderId = key && token ? readPreviewBuyerDraft(token, key) : null;
  if (!orderId) {
    return NextResponse.json({ error: "Preview order is unavailable." }, { status: 404, headers });
  }

  const result = await callZayviAwsApi("/orders/" + encodeURIComponent(orderId));
  if (!result.ok && result.status !== 404) {
    return NextResponse.json({ error: "Could not check this Preview order." }, { status: 503, headers });
  }

  type PreviewOrder = Parameters<typeof previewReceipt>[0] & {
    id?: string;
    marketCode?: string;
    currency?: string;
    source?: string;
  };
  const order = result.ok ? (result.data as { order?: PreviewOrder } | null)?.order : undefined;

  if (order?.id !== orderId || order.source !== "preview" ||
      order.marketCode !== market || order.currency !== (market === "GB" ? "GBP" : "NGN")) {
    return NextResponse.json({ error: "Preview order is unavailable." }, { status: 404, headers });
  }

  return NextResponse.json({
    orderNumber: order.orderNumber,
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    testMode: true,
    ...(requestedMarket ? { receipt: previewReceipt(order, market) } : {}),
  }, { headers });
}
