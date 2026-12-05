import { priceBreakdown, type PricingInputs } from "@/lib/discovery/pricing";

const SYMBOL: Record<string, string> = { GBP: "£", NGN: "₦" };

/** Where the owner's price sits against a similar product elsewhere, and what matching it would leave. */
export function CompetitorLine({ price, competitor, inputs, currency }: { price: number; competitor: number; inputs: PricingInputs | null; currency: string }) {
  if (!Number.isFinite(price) || !Number.isFinite(competitor) || competitor <= 0 || price < 0) return null;
  const symbol = SYMBOL[currency] ?? "";
  const difference = ((price - competitor) / competitor) * 100;
  const rounded = Math.round(Math.abs(difference));
  const where = rounded === 0 ? "the same as" : `${rounded}% ${difference > 0 ? "higher than" : "lower than"}`;
  const matched = inputs ? priceBreakdown(inputs, competitor) : null;
  return (
    <p className="mt-2 text-sm" aria-live="polite" data-testid="competitor-line">
      Your price is <strong>{where}</strong> the {symbol}{competitor.toFixed(2)} you entered.
      {matched ? (
        matched.profit <= 0
          ? ` Matching it would lose money (${symbol}${matched.profit.toFixed(2)} per sale).`
          : ` Matching it, you would keep ${symbol}${matched.profit.toFixed(2)} per sale (${matched.marginPercent}%).`
      ) : null}
    </p>
  );
}
