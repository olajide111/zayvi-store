import { NextRequest, NextResponse } from "next/server";
import { callZayviAwsApi } from "@/lib/aws-api";
import { createSquareSandboxLink, issueSquareCheckout, squareCheckoutCookie, squareCheckoutMaxAge } from "@/lib/merchant-square-preview";
import { resolveCheckoutConnection } from "@/lib/checkout-connection";
import { paymentStoreIdForOrder } from "@/lib/store-payment-scope";
import { previewBuyerDraftCookie, previewBuyerDraftKey, readPreviewBuyerDraft } from "@/lib/preview-buyer-draft";

export async function POST(request: NextRequest) {
  const headers = { "cache-control": "no-store" };
  const key = previewBuyerDraftKey(request, process.env, "GB");
  const token = request.cookies.get(previewBuyerDraftCookie)?.value;
  const id = key && token ? readPreviewBuyerDraft(token, key) : null;
  const body = await request.json().catch(() => null);
  if (!id || typeof body?.orderNumber !== "string" || !/^[A-Za-z0-9_.:-]{1,64}$/.test(body.orderNumber)) {
    return NextResponse.json({ error: "Open Square from your saved UK bag." }, { status: 404, headers });
  }
  let stage = "read-draft";
  try {
    const result = await callZayviAwsApi("/orders/" + encodeURIComponent(id));
    const order = result.ok ? result.data as { order?: {
      id: string; orderNumber: string; total: number | string; currency: string; marketCode: string;
      source: string; storeSlug?: string | null; orderStatus: string; paymentStatus: string; deliveryAddress?: { countryCode?: string };
    } } : null;
    const draft = order?.order;
    const amount = Number(draft?.total) * 100;
    const total = Math.round(amount);
    if (draft?.id !== id || draft.orderNumber !== body.orderNumber || draft.source !== "preview" ||
        draft.currency !== "GBP" || draft.marketCode !== "GB" || draft.deliveryAddress?.countryCode !== "GB" ||
        draft.orderStatus !== "draft" || draft.paymentStatus !== "unpaid" ||
        !Number.isSafeInteger(total) || total <= 0 || Math.abs(amount - total) > 0.000001) {
      return NextResponse.json({ error: "This checkout requires an unpaid UK Preview order." }, { status: 409, headers });
    }

    // The order's own store decides which payment connection may be used, never the host it is being paid from.
    const connection = await resolveCheckoutConnection("GB", { storeId: paymentStoreIdForOrder(draft.storeSlug) });
    if (!connection.available) {
      return NextResponse.json({ error: connection.message, code: "payment_unavailable" }, { status: 409, headers });
    }

    stage = "create-payment-link";
    const payment = await createSquareSandboxLink({
      storeId: id, product: draft.orderNumber, area: "United Kingdom",
      price: total, shipping: 0, total, revision: "storefront-draft-v1",
    }, id, false, draft.orderNumber);
    stage = "register-payment-link";
    const registered = await callZayviAwsApi("/payment-attempts/square/sandbox-register", {
      method: "POST",
      body: { orderNumber: draft.orderNumber, squareOrderId: payment.orderId, amountMinor: total },
    });
    if (!registered.ok || (registered.data as { registered?: unknown } | null)?.registered !== true) {
      const reason = (registered.data as { error?: unknown } | null)?.error;
      console.warn("Square Preview draft registration failed", {
        status: registered.status,
        databaseError: reason === "square_sandbox_record_failed",
      });
      return NextResponse.json({ error: "Could not link Square test checkout to this draft. Try again." }, { status: 503, headers });
    }

    stage = "prepare-return";
    const response = NextResponse.json({ checkoutUrl: payment.url }, { headers });
    response.cookies.set(squareCheckoutCookie, issueSquareCheckout(payment.orderId, total, "buyer:" + draft.orderNumber), {
      httpOnly: true, secure: true, sameSite: "lax", path: "/checkout/square", maxAge: squareCheckoutMaxAge,
    });
    return response;
  } catch {
    console.warn("Square Preview checkout failed", { stage });
    return NextResponse.json({ error: "Could not open Square test checkout. Try again." }, { status: 503, headers });
  }
}
