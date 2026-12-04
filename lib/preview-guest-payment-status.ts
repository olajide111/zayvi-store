const labels = {
  unpaid: "Awaiting test payment",
  pending: "Awaiting confirmation from Kredal",
  paid: "Test payment verified",
  failed: "Test payment was unsuccessful",
  cancelled: "Test checkout was cancelled",
  partially_refunded: "Test payment partially refunded",
  refunded: "Test payment refunded",
} as const;

type Status = keyof typeof labels;

export function readGuestPaymentStatus(
  value: { orderNumber?: unknown; paymentStatus?: unknown; orderStatus?: unknown } | null,
  orderNumber: string,
) {
  if (!value || value.orderNumber !== orderNumber || typeof value.paymentStatus !== "string" ||
      !Object.hasOwn(labels, value.paymentStatus) || value.paymentStatus === "cancelled") return null;
  const status = value.orderStatus === "cancelled" && ["unpaid", "pending", "failed"].includes(value.paymentStatus)
    ? "cancelled" : value.paymentStatus as Status;
  return {
    status,
    label: labels[status],
    awaitingPayment: status === "unpaid" || status === "pending",
    canOpenCheckout: (status === "unpaid" && value.orderStatus === "draft") ||
      ((status === "pending" || status === "failed") && value.orderStatus === "pending_payment"),
  };
}

export function guestPaymentPollDelay(returned: boolean, check: number, retryable: boolean) {
  return returned && retryable && check < 8 ? 3000 : null;
}
