import { NextRequest, NextResponse } from "next/server";
import { loadActiveKredalTestConnection, startKredalTestCheckout } from "@/lib/kredal-test-checkout";
import { checkoutUrlIsValid } from "@/lib/merchant-test-checkout";
import { resolveCheckoutConnection } from "@/lib/checkout-connection";
import { storeIdForHost } from "@/lib/store-payment-scope";
import { merchantPreviewOrigin } from "@/lib/merchant-preview-connection";
import { previewBuyerDraftCookie, previewBuyerDraftKey, readPreviewBuyerDraft } from "@/lib/preview-buyer-draft";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const headers = { "cache-control": "no-store" };
  const key = previewBuyerDraftKey(request);
  const token = request.cookies.get(previewBuyerDraftCookie)?.value;
  const orderId = key && token ? readPreviewBuyerDraft(token, key) : null;
  if (!orderId) {
    return NextResponse.json({ error: "Preview order is unavailable." }, { status: 404, headers });
  }

  const body = await request.json().catch(() => null);
  const orderNumber = body?.orderNumber;
  if (typeof orderNumber !== "string" || !/^[A-Za-z0-9_.:-]{1,64}$/.test(orderNumber)) {
    return NextResponse.json({ error: "The saved order reference is required." }, { status: 400, headers });
  }

  const connection = await resolveCheckoutConnection("NG", { storeId: storeIdForHost(request.headers.get("host")), loadKredalConnection: loadActiveKredalTestConnection });
  if (!connection.available) {
    return NextResponse.json({ error: connection.message, code: "payment_unavailable" }, { status: 409, headers });
  }

  const callbackUrl = new URL("/checkout/test", merchantPreviewOrigin);
  callbackUrl.search = new URLSearchParams({ order: orderNumber, returned: "1" }).toString();

  try {
    const result = await startKredalTestCheckout(orderId, callbackUrl.href, orderNumber);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 409, headers });
    }
    if (checkoutUrlIsValid(result.checkout.checkoutUrl)) {
      return NextResponse.json({ checkoutUrl: result.checkout.checkoutUrl }, { headers });
    }
  } catch {
    console.error("Preview buyer test checkout could not start");
  }

  return NextResponse.json({ error: "Could not open Kredal test checkout. Try again." }, { status: 503, headers });
}
