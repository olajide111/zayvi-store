import { NextRequest, NextResponse } from "next/server";
import { callZayviAwsApi } from "@/lib/aws-api";
import { hasAdminSession } from "@/lib/admin-auth";
import { orderStoreForRequest } from "@/lib/store-payment-scope";
import { storefrontApiMarket } from "@/lib/storefront-market-server";
import { isDeliveryQuote } from "@/lib/delivery";
import {
  previewBuyerDraftCookie,
  previewBuyerDraftKey,
  previewBuyerDraftMaxAge,
  signPreviewBuyerDraft,
} from "@/lib/preview-buyer-draft";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (process.env.VERCEL_ENV === "production") {
    return NextResponse.json(
      { error: "Draft order creation is disabled in production." },
      { status: 503 }
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid order request." }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid order request." }, { status: 400 });
  }

  const payload = body as {
    customerName?: unknown;
    customerEmail?: unknown;
    phone?: unknown;
    idempotencyKey?: unknown;
    marketCode?: unknown;
    items?: unknown;
    deliveryAddress?: unknown;
    shippingMinor?: unknown;
    expectedSubtotalMinor?: unknown;
    store?: unknown;
  };

  const customerName =
    typeof payload.customerName === "string" ? payload.customerName.trim() : "";
  const customerEmail =
    typeof payload.customerEmail === "string"
      ? payload.customerEmail.trim().toLowerCase()
      : "";
  const phone =
    typeof payload.phone === "string" && payload.phone.trim()
      ? payload.phone.trim()
      : undefined;
  const requestedMarket = typeof payload.marketCode === "string"
    ? payload.marketCode.trim().toUpperCase()
    : payload.marketCode;

  const idempotencyKey =
    typeof payload.idempotencyKey === "string"
      ? payload.idempotencyKey.trim()
      : "";

  if (!customerName || !customerEmail || !customerEmail.includes("@")) {
    return NextResponse.json(
      { error: "Name and a valid email are required." },
      { status: 400 }
    );
  }

  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) {
    return NextResponse.json(
      { error: "A valid order idempotency key is required." },
      { status: 400 }
    );
  }

  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    return NextResponse.json({ error: "Your cart is empty." }, { status: 400 });
  }

  if (payload.expectedSubtotalMinor !== undefined &&
      (typeof payload.expectedSubtotalMinor !== "number" ||
       !Number.isSafeInteger(payload.expectedSubtotalMinor) || payload.expectedSubtotalMinor < 0)) {
    return NextResponse.json({ error: "Review the current basket subtotal before saving." }, { status: 400 });
  }

  const items = payload.items.map((raw) => {
    const item = (raw ?? {}) as {
      id?: unknown;
      qty?: unknown;
      selectedColor?: unknown;
      selectedSize?: unknown;
    };

    return {
      id: typeof item.id === "string" ? item.id : "",
      qty: Number(item.qty),
      selectedColor:
        typeof item.selectedColor === "string"
          ? item.selectedColor
          : undefined,
      selectedSize:
        typeof item.selectedSize === "string"
          ? item.selectedSize
          : undefined,
    };
  });

  const store = orderStoreForRequest({ host: request.headers.get("host"), requested: payload.store, isStaff: hasAdminSession(request) });
  if (!store.ok) return NextResponse.json({ error: store.error }, { status: store.status });

  const selection = await storefrontApiMarket(requestedMarket);
  if (selection.error) return selection.error;
  const { market: marketCode } = selection;

  if (payload.deliveryAddress !== undefined) {
    if (!Number.isSafeInteger(payload.shippingMinor) || Number(payload.shippingMinor) < 0) {
      return NextResponse.json({ error: "Review the current delivery fee before saving." }, { status: 400 });
    }

    const quote = await callZayviAwsApi(`/delivery-settings?market=${marketCode}`);
    if (!quote.ok || !isDeliveryQuote(quote.data, marketCode)) {
      return NextResponse.json({ error: "Preview delivery setup is unavailable." }, { status: 503 });
    }
  }

  const result = await callZayviAwsApi("/orders", {
    method: "POST",
    body: {
      customerName,
      customerEmail,
      phone,
      idempotencyKey,
      marketCode,
      items,
      deliveryAddress: payload.deliveryAddress,
      shippingMinor: payload.shippingMinor,
      expectedSubtotalMinor: payload.expectedSubtotalMinor,
      storeSlug: store.storeSlug,
    },
  });

  if (!result.ok) {
    const backend =
      result.data && typeof result.data === "object"
        ? (result.data as { error?: unknown; code?: unknown })
        : undefined;

    return NextResponse.json(
      {
        error:
          typeof backend?.error === "string"
            ? backend.error
            : "Unable to create Preview draft order.",
        ...(backend?.code === "draft_subtotal_changed" ? { code: backend.code } : {}),
      },
      { status: result.status || 502 }
    );
  }

  const data = result.data as { order?: { id?: string; currency?: string; orderStatus?: string } } | null;
  const order = data?.order;
  const key = payload.deliveryAddress != null && payload.expectedSubtotalMinor !== undefined
    ? previewBuyerDraftKey(request, process.env, marketCode)
    : null;
  const token = key && typeof order?.id === "string" && order.currency === (marketCode === "GB" ? "GBP" : "NGN") && order.orderStatus === "draft"
    ? signPreviewBuyerDraft(order.id, key)
    : null;

  const response = NextResponse.json(token ? { ...data, buyerTestCheckout: marketCode === "NG", buyerSquareCheckout: marketCode === "GB" } : data, {
    status: 201,
    headers: {
      "cache-control": "no-store",
    },
  });

  if (token) {
    response.cookies.set(previewBuyerDraftCookie, token, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/api/storefront/checkout",
      maxAge: previewBuyerDraftMaxAge,
    });
  }

  return response;
}
