import "server-only";

import { createHash } from "node:crypto";
import { callZayviAwsApi } from "@/lib/aws-api";
import { createKredalPayment } from "@/lib/kredal-pay";
import { checkoutUrlIsValid } from "@/lib/merchant-test-checkout";

export function requireKredalTestMode() {
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("Kredal test payments are disabled in production.");
  }

  if (process.env.KREDAL_MODE !== "test") {
    throw new Error("KREDAL_MODE must be set to test.");
  }
}

function toMinorUnits(amount: number) {
  const scaled = amount * 100;
  const rounded = Math.round(scaled);

  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    !Number.isSafeInteger(rounded) ||
    Math.abs(scaled - rounded) > 0.000001
  ) {
    throw new Error("Order amount cannot be represented safely in kobo.");
  }

  return rounded;
}

async function loadOrder(orderId: string) {
  const result = await callZayviAwsApi(
    "/orders/" + encodeURIComponent(orderId)
  );

  if (!result.ok) {
    throw new Error("Unable to load the Zayvi order.");
  }

  const payload = result.data as {
    order?: {
      id?: string;
      orderNumber?: string;
      customerEmail?: string;
      marketCode?: string;
      currency?: string;
      total?: number;
      paymentStatus?: string;
      orderStatus?: string;
      source?: string;
      deliveryAddress?: { countryCode?: string } | null;
    };
  } | null;

  if (payload?.order?.id !== orderId || !payload.order.orderNumber) {
    throw new Error("Zayvi order details are incomplete.");
  }

  return {
    id: payload.order.id,
    orderNumber: payload.order.orderNumber,
    customerEmail: payload.order.customerEmail,
    marketCode: payload.order.marketCode || "",
    currency: payload.order.currency || "",
    total: Number(payload.order.total),
    paymentStatus: payload.order.paymentStatus || "",
    orderStatus: payload.order.orderStatus || "",
    source: payload.order.source,
    deliveryCountry: payload.order.deliveryAddress?.countryCode,
  };
}

export async function loadActiveKredalTestConnection() {
  const result = await callZayviAwsApi("/payment-connections/kredal");

  if (!result.ok) {
    throw new Error("Unable to load the Kredal store connection.");
  }

  const payload = result.data as {
    connection?: {
      externalConnectionId?: string;
      status?: string;
    } | null;
  };

  if (
    payload.connection?.status !== "active" ||
    !payload.connection.externalConnectionId
  ) {
    throw new Error("The Zayvi store does not have an active Kredal connection.");
  }

  return payload.connection.externalConnectionId;
}

export async function startKredalTestCheckout(orderId: string, callbackUrl: string, buyerOrderNumber?: string) {
  requireKredalTestMode();

  const order = await loadOrder(orderId);

  if (
    order.marketCode !== "NG" ||
    order.currency !== "NGN" ||
    !["draft", "pending_payment"].includes(order.orderStatus) ||
    !["unpaid", "pending"].includes(order.paymentStatus)
  ) {
    return { ok: false as const, error: "Kredal test checkout requires an unpaid NGN order." };
  }

  const amountMinor = toMinorUnits(order.total);
  if (buyerOrderNumber !== undefined) {
    if (order.orderNumber !== buyerOrderNumber || order.source !== "preview" || order.deliveryCountry !== "NG") {
      return { ok: false as const, error: "This test checkout does not match the saved Nigeria order." };
    }

    if (order.orderStatus === "pending_payment") {
      const result = await callZayviAwsApi("/payment-attempts/kredal?orderId=" + encodeURIComponent(order.id));
      const attempt = result.ok ? (result.data as { attempt?: {
        providerReference?: string;
        status?: string;
        providerPayload?: { zayvi_checkout_channel?: string; checkout_url?: string };
      } } | null)?.attempt : null;
      if (attempt?.status !== "pending" || !attempt.providerReference ||
          attempt.providerPayload?.zayvi_checkout_channel !== "preview_buyer" ||
          !checkoutUrlIsValid(attempt.providerPayload.checkout_url)) {
        return { ok: false as const, error: "A payment is already in progress. Check the order status." };
      }
      return {
        ok: true as const,
        checkout: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          amountMinor,
          currency: "NGN" as const,
          checkoutUrl: attempt.providerPayload.checkout_url,
          providerReference: attempt.providerReference,
          attempt: null,
          testMode: true,
        },
      };
    }
  }

  const connectionId = await loadActiveKredalTestConnection();
  const idempotencyKey =
    "kredal-test-" +
    createHash("sha256")
      .update(order.id + ":" + order.orderNumber)
      .digest("hex")
      .slice(0, 48);

  const payment = await createKredalPayment({
    connectionId,
    amountMinor,
    reference: order.orderNumber,
    idempotencyKey,
    description: "ZAYVI test order " + order.orderNumber,
    customerEmail: order.customerEmail,
    callbackUrl,
    metadata: {
      zayvi_order_id: order.id,
      mode: "test",
    },
    expiresInHours: 2,
    preferredMethod: "card",
  });

  if (buyerOrderNumber !== undefined && (
    !checkoutUrlIsValid(payment.checkout_url) ||
    (typeof payment.id !== "string" || !payment.id.trim()) ||
    (payment.reference !== undefined && payment.reference !== order.orderNumber) ||
    (payment.amount_minor !== undefined && payment.amount_minor !== amountMinor) ||
    (payment.currency !== undefined && payment.currency !== "NGN")
  )) {
    return { ok: false as const, error: "Kredal did not return a valid hosted checkout for this order. Please try again." };
  }

  const providerReference =
    (typeof payment.id === "string" && payment.id) ||
    (typeof payment.reference === "string" && payment.reference) ||
    order.orderNumber;

  const persisted = await callZayviAwsApi(
    "/payment-attempts/kredal",
    {
      method: "POST",
      body: {
        orderId: order.id,
        idempotencyKey,
        providerReference,
        providerPayload: {
          ...payment,
          mode: "test",
          ...(buyerOrderNumber === undefined ? {} : { zayvi_checkout_channel: "preview_buyer" }),
        },
      },
    }
  );

  if (!persisted.ok) {
    throw new Error("Kredal payment was created but Zayvi could not persist it.");
  }

  return {
    ok: true as const,
    checkout: {
      orderId: order.id,
      orderNumber: order.orderNumber,
      amountMinor,
      currency: "NGN" as const,
      checkoutUrl: payment.checkout_url || null,
      providerReference,
      attempt: (persisted.data as { attempt?: unknown } | null)?.attempt ?? null,
      testMode: true,
    },
  };
}
