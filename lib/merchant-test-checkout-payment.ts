import type { KredalPayment } from "./kredal-pay";
import { parseTestCheckoutPayment, type TestCheckoutOrder } from "./merchant-test-checkout";

const paymentStatuses = {
  created: "pending",
  pending: "pending",
  succeeded: "paid",
  failed: "failed",
  cancelled: "cancelled",
  expired: "expired",
  refunded: "refunded",
  partially_refunded: "partially_refunded",
} as const;

export function acceptKredalTestPayment(order: TestCheckoutOrder, provider: KredalPayment, opening = false) {
  const total = order.quote.priceMinor + order.quote.deliveryMinor;
  // Initiation is scoped by the provider request. Confirmation requires the provider's full payment details.
  if ((!opening || provider.reference !== undefined) && provider.reference !== order.reference ||
      (!opening || provider.currency !== undefined) && provider.currency?.toUpperCase() !== "NGN" ||
      (!opening || provider.amount_minor !== undefined) && provider.amount_minor !== total ||
      (order.payment && provider.id !== order.payment.paymentId)) return null;

  const providerStatus = provider.payment_state?.trim().toLowerCase() ?? "";
  if (!opening && !Object.hasOwn(paymentStatuses, providerStatus)) return null;
  const status = opening ? "pending" : paymentStatuses[providerStatus as keyof typeof paymentStatuses];
  const checkoutUrl = status === "pending" ? provider.checkout_url ?? order.payment?.checkoutUrl ?? null : null;
  if (opening && !checkoutUrl) return null;

  return parseTestCheckoutPayment({
    reference: order.reference,
    paymentId: provider.id,
    checkoutUrl,
    status,
  });
}
