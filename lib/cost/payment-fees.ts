/**
 * Payment-fee helpers. Rates are INPUT DATA supplied by the owner from the
 * provider's own pricing page or contract. This file contains no real rates:
 * every template rate is null, meaning "owner to fill".
 */
export type CurrencyCode = "GBP" | "NGN" | "USD";

export type PaymentFeeRate = {
  /** Percentage of the order value, for example 2.5 means 2.5%. null = owner to fill. */
  percent: number | null;
  /** Flat fee per payment in the SAME currency as the order. null = owner to fill. */
  fixed: number | null;
  /** Extra percentage for cross-border or currency-conversion payments. Optional. */
  crossBorderPercent?: number | null;
  /** Optional cap on the fee per payment, same currency as the order. */
  cap?: number | null;
};

export type PaymentFeeResult = { fee: number; net: number; complete: boolean; missing: string[] };

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Fee for one payment. Missing (null) rates count as zero and are reported in `missing`. */
export function calculatePaymentFee(amount: number, rate: PaymentFeeRate, options: { crossBorder?: boolean } = {}): PaymentFeeResult {
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Payment amount must be zero or more.");
  const missing: string[] = [];
  if (rate.percent === null) missing.push("percent");
  if (rate.fixed === null) missing.push("fixed");
  if (options.crossBorder && rate.crossBorderPercent === null) missing.push("crossBorderPercent");
  if (amount === 0) return { fee: 0, net: 0, complete: missing.length === 0, missing };
  const percent = (rate.percent ?? 0) + (options.crossBorder ? rate.crossBorderPercent ?? 0 : 0);
  let fee = (amount * percent) / 100 + (rate.fixed ?? 0);
  if (rate.cap != null) fee = Math.min(fee, rate.cap);
  fee = round2(fee);
  return { fee, net: round2(amount - fee), complete: missing.length === 0, missing };
}

/** Total fee for many orders of the same value. */
export function monthlyPaymentFees(orders: number, averageOrderValue: number, rate: PaymentFeeRate, options: { crossBorderShare?: number } = {}) {
  const share = Math.min(1, Math.max(0, options.crossBorderShare ?? 0));
  const domestic = calculatePaymentFee(averageOrderValue, rate);
  const cross = calculatePaymentFee(averageOrderValue, rate, { crossBorder: true });
  const perOrder = round2(domestic.fee * (1 - share) + cross.fee * share);
  return {
    perOrder,
    total: round2(perOrder * orders),
    complete: domestic.complete && (share === 0 || cross.complete),
    missing: Array.from(new Set([...domestic.missing, ...(share > 0 ? cross.missing : [])])),
  };
}

/** Providers the owner has said they are considering. All rates are blank on purpose. */
export const PAYMENT_PROVIDER_TEMPLATES: Record<string, { label: string; rates: Record<"GBP" | "NGN", PaymentFeeRate> }> = {
  stripe: { label: "Stripe", rates: { GBP: blank(), NGN: blank() } },
  paypal: { label: "PayPal", rates: { GBP: blank(), NGN: blank() } },
  square: { label: "Square", rates: { GBP: blank(), NGN: blank() } },
  nigerian_local: { label: "Nigerian local card/bank processor (owner to choose)", rates: { GBP: blank(), NGN: blank() } },
};

function blank(): PaymentFeeRate {
  return { percent: null, fixed: null, crossBorderPercent: null, cap: null };
}
