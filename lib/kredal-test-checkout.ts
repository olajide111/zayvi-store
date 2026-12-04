import "server-only";

import { createHash } from "node:crypto";
import { callZayviAwsApi } from "@/lib/aws-api";
import { createKredalPayment, getKredalPayment } from "@/lib/kredal-pay";
import { reconcileKredalTestPayment } from "@/lib/kredal-test-reconciliation";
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

type KredalCheckoutResult = { ok: false; error: string } | { ok: true; checkout: {
  orderId: string; orderNumber: string; amountMinor: number; currency: "NGN";
  checkoutUrl: string | null; providerReference: string; attempt: unknown; testMode: boolean;
} };

export async function startKredalTestCheckout(orderId: string, callbackUrl: string, buyerOrderNumber?: string, refreshedExpiry = false): Promise<KredalCheckoutResult> {
  requireKredalTestMode();

  const order = await loadOrder(orderId);

  if (
    order.marketCode !== "NG" ||
    order.currency !== "NGN" ||
    !["draft", "pending_payment"].includes(order.orderStatus) ||
    !["unpaid", "pending", "failed"].includes(order.paymentStatus)
  ) {
    return { ok: false as const, error: "Kredal test checkout requires an unpaid NGN order." };
  }

  const amountMinor = toMinorUnits(order.total);
  if (buyerOrderNumber !== undefined &&
      (order.orderNumber !== buyerOrderNumber || order.source !== "preview" || order.deliveryCountry !== "NG")) {
    return { ok: false as const, error: "This test checkout does not match the saved Nigeria order." };
  }

  const buyer = buyerOrderNumber !== undefined;
  const channel = buyer ? "preview_buyer" : "preview_admin";
  const attemptResult = await callZayviAwsApi("/payment-attempts/kredal?orderId=" + encodeURIComponent(order.id));
  if (!attemptResult.ok) throw new Error("Unable to load the latest Kredal payment attempt.");
  const previous = (attemptResult.data as { attempt?: {
    id?: string;
    providerReference?: string;
    connectionId?: string;
    attemptCount?: number;
    status?: string;
    providerPayload?: { zayvi_checkout_channel?: string; checkout_url?: string; payment_state?: string; zayvi_kredal_connection?: string; connection_id?: string };
  } | null } | null)?.attempt;
  const previousChannel = previous?.providerPayload?.zayvi_checkout_channel ?? "preview_admin";

  if (previous?.status === "pending" && previousChannel === channel && previous.providerReference &&
      checkoutUrlIsValid(previous.providerPayload?.checkout_url)) {
    if (!previous.connectionId ||
        (previous.providerPayload.zayvi_kredal_connection && previous.providerPayload.zayvi_kredal_connection !== previous.connectionId)) {
      throw new Error("The existing checkout does not match the active Kredal connection.");
    }
    const live = await getKredalPayment(previous.connectionId, previous.providerReference);
    if (live.id !== previous.providerReference || live.reference !== order.orderNumber ||
        live.amount_minor !== amountMinor || live.currency !== "NGN") {
      throw new Error("Kredal did not verify the saved checkout.");
    }
    if (live.payment_state === "expired" && !refreshedExpiry) {
      const result = await reconcileKredalTestPayment(order.id, live, "expired", null);
      if (!result.applied) return { ok: false as const, error: "The payment changed while Zayvi checked it. Refresh the order." };
      return startKredalTestCheckout(orderId, callbackUrl, buyerOrderNumber, true);
    }
    if (live.payment_state !== "created" && live.payment_state !== "pending") {
      return { ok: false as const, error: "This checkout has already changed. Check the order payment status." };
    }
    return {
      ok: true as const,
      checkout: {
        orderId: order.id, orderNumber: order.orderNumber, amountMinor, currency: "NGN" as const,
        checkoutUrl: previous.providerPayload.checkout_url, providerReference: previous.providerReference,
        attempt: null, testMode: true,
      },
    };
  }

  const connectionId = await loadActiveKredalTestConnection();
  let attemptNumber = 1;
  if (previous) {
    if (order.source !== "preview" || order.paymentStatus !== "failed" || previous.status !== "failed" ||
        previous.providerPayload?.payment_state !== "expired" || previousChannel !== channel ||
        !previous.id || !previous.providerReference || previous.connectionId !== connectionId ||
        (previous.providerPayload.zayvi_kredal_connection ?? previous.providerPayload.connection_id) !== connectionId ||
        typeof previous.attemptCount !== "number" || !Number.isSafeInteger(previous.attemptCount) ||
        previous.attemptCount < 1 || previous.attemptCount >= Number.MAX_SAFE_INTEGER) {
      return { ok: false as const, error: "Check the latest payment status before opening another checkout." };
    }
    attemptNumber = previous.attemptCount + 1;
  } else if (order.paymentStatus !== "unpaid" || order.orderStatus !== "draft") {
    return { ok: false as const, error: "There is no verified expired attempt to retry." };
  }

  const idempotencyKey = "kredal-test-" + createHash("sha256")
    .update(order.id + ":" + order.orderNumber + (attemptNumber > 1 ? ":attempt-" + attemptNumber : ""))
    .digest("hex").slice(0, 48);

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

  if ((buyer || attemptNumber > 1) && (
    !checkoutUrlIsValid(payment.checkout_url) ||
    (typeof payment.id !== "string" || !payment.id.trim()) ||
    (payment.reference !== undefined && payment.reference !== order.orderNumber) ||
    (payment.amount_minor !== undefined && payment.amount_minor !== amountMinor) ||
    (payment.currency !== undefined && payment.currency !== "NGN") ||
    (attemptNumber > 1 && (payment.attempt !== attemptNumber ||
      payment.previous_attempt_id !== previous?.providerReference || payment.id === previous?.providerReference))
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
        ...(previous ? { previousAttemptId: previous.id } : {}),
        providerPayload: {
          ...payment,
          mode: "test",
          zayvi_checkout_channel: channel,
          zayvi_kredal_connection: connectionId,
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
