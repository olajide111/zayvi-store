const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function refundRecordId(value: unknown) {
  return typeof value === "string" && uuid.test(value) ? value.toLowerCase() : null;
}

export function resolveKredalReturnRefund(value: unknown, returnId: string, orderId: string) {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const amount = record.requestedRefundAmount;
  if (record.id !== returnId || record.orderId !== orderId || record.orderSource !== "preview" ||
    record.marketCode !== "NG" || record.currency !== "NGN" ||
    (record.status !== "approved" && record.status !== "received") ||
    record.refundStatus !== "pending_provider" || record.providerRefundReference || typeof amount !== "number" ||
    (record.orderPaymentStatus !== "paid" && record.orderPaymentStatus !== "partially_refunded" &&
     record.orderPaymentStatus !== "refunded")) return null;

  const amountMinor = Math.round(amount * 100);
  if (amountMinor < 1 || !Number.isSafeInteger(amountMinor) || Math.abs(amount * 100 - amountMinor) > 0.000001) return null;
  return { amountMinor, idempotencyKey: "kredal-refund-" + returnId };
}
