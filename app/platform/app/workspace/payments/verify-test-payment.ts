import { cancelKredalPayment, getKredalPayment } from "@/lib/kredal-pay";
import { acceptKredalTestPayment } from "@/lib/merchant-test-checkout-payment";
import type { TestCheckoutOrder } from "@/lib/merchant-test-checkout";

export async function verifyKredalTestPayment(order: TestCheckoutOrder) {
  if (!order.payment) return null;

  const { connectionId } = order;
  const { paymentId } = order.payment;
  const verified = acceptKredalTestPayment(order, await getKredalPayment(connectionId, paymentId));
  if (verified?.status !== "pending" || !order.stockHeldUntil || order.stockHeldUntil > Date.now()) return verified;

  await cancelKredalPayment(connectionId, paymentId).catch(() => null);
  return acceptKredalTestPayment(order, await getKredalPayment(connectionId, paymentId));
}
