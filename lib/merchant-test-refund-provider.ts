import "server-only";

import { getKredalPayment, getKredalStoreConnection, refundKredalPayment, type KredalPayment } from "./kredal-pay";
import { kredalSellerBinding } from "./kredal-seller-binding";
import { refundSquareSandboxOrder } from "./merchant-square-preview";
import { testProviderReference, type TestRefundTarget } from "./merchant-test-return";
import type { OwnerStoreSummary } from "./owner-store-summary-rpc";

function assertKredalTestPayment(target: Extract<TestRefundTarget, { provider: "kredal" }>, payment: KredalPayment) {
  if (payment.id !== target.paymentId || payment.reference !== target.reference ||
      payment.amount_minor !== target.amountMinor || payment.currency?.toUpperCase() !== "NGN" ||
      payment.livemode === true || payment.mode === "live" || payment.metadata?.mode === "live") {
    throw new Error("Kredal payment did not match the Preview order.");
  }
}

export async function confirmMerchantTestRefund(target: TestRefundTarget, store: OwnerStoreSummary) {
  if (process.env.VERCEL !== "1" || process.env.VERCEL_ENV !== "preview") throw new Error("Preview refunds only.");
  if (target.provider === "square") return refundSquareSandboxOrder(target);

  if (process.env.KREDAL_MODE !== "test" || !process.env.KREDAL_PLATFORM_KEY ||
      kredalSellerBinding(await getKredalStoreConnection(target.connectionId), target.connectionId, store) !== "active") {
    throw new Error("An active Kredal Pay test connection is required.");
  }
  let payment = await getKredalPayment(target.connectionId, target.paymentId);
  assertKredalTestPayment(target, payment);
  if (payment.payment_state === "succeeded" && !payment.refunded_minor) {
    await refundKredalPayment({
      connectionId: target.connectionId, idOrReference: target.paymentId,
      idempotencyKey: "return-" + target.reference,
      amountMinor: target.amountMinor,
    });
    payment = await getKredalPayment(target.connectionId, target.paymentId);
    assertKredalTestPayment(target, payment);
  }
  if (payment.payment_state !== "refunded" || payment.refunded_minor !== target.amountMinor) return null;

  const refund = payment.refunds?.length === 1 ? payment.refunds[0] : undefined;
  const refundId = refund?.id ?? refund?.refund_id;
  return { amountMinor: payment.refunded_minor, ...(testProviderReference(refundId) ? { refundId } : {}) };
}
