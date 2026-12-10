import type { PriceBreakdown } from "@/lib/discovery/pricing";

const SYMBOL: Record<string, string> = { GBP: "£", NGN: "₦" };

/** What the owner keeps from one sale, line by line. Shown live inside the approve pop-up. */
export default function ProfitSummary({ breakdown, currency, settingsLine }: { breakdown: PriceBreakdown | null; currency: string; settingsLine: string }) {
  const symbol = SYMBOL[currency] ?? "";
  const money = (value: number) => `${value < 0 ? "-" : ""}${symbol}${Math.abs(value).toFixed(2)}`;
  if (!breakdown) {
    return <p className="mt-4 text-sm text-[#52635b]">Type a price to see what you keep from each sale.</p>;
  }
  const loses = breakdown.profit <= 0;
  const rows: Array<[string, string]> = [
    ["You charge the customer", money(breakdown.price)],
    ["Supplier cost", `-${money(breakdown.cost).replace("-", "")}`],
    ["Shipping you pay", `-${money(breakdown.shipping).replace("-", "")}`],
    ["Packing", `-${money(breakdown.packing).replace("-", "")}`],
    ["Payment fee", `-${money(breakdown.paymentFee).replace("-", "")}`],
  ];
  if (breakdown.otherCosts > 0) rows.push(["Returns, platform fee and ads", `-${money(breakdown.otherCosts).replace("-", "")}`]);
  if (breakdown.vat > 0) rows.splice(1, 0, ["VAT included in the price", `-${money(breakdown.vat).replace("-", "")}`]);
  return (
    <div className="mt-4 rounded-xl border border-[#dfe6e1] bg-[#f7f8f6] p-3 text-sm" aria-live="polite">
      <table className="w-full border-collapse">
        <caption className="sr-only">What you keep from one sale at this price</caption>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th scope="row" className="py-0.5 pr-3 text-left font-normal">{label}</th>
              <td className="py-0.5 text-right tabular-nums">{value}</td>
            </tr>
          ))}
          <tr className="border-t border-[#cbd8cf]">
            <th scope="row" className="py-1 pr-3 text-left font-semibold">You keep per sale</th>
            <td className={`py-1 text-right font-semibold tabular-nums ${loses ? "text-red-800" : "text-[#215241]"}`}>
              {money(breakdown.profit)} ({breakdown.marginPercent}%)
            </td>
          </tr>
        </tbody>
      </table>
      {loses && <p role="alert" className="mt-2 font-semibold text-red-800">This price loses money on every sale.</p>}
      <p className="mt-2 text-xs text-[#52635b]">
        {breakdown.breakEven === null ? "Fees alone are more than the price." : `Lowest price that does not lose money: ${money(breakdown.breakEven)}.`}{" "}
        {settingsLine} {breakdown.vat > 0 ? "" : "VAT is not included. "}Customs duty is not included. Returns, platform fee and ads are counted only if set in Cost settings.
      </p>
    </div>
  );
}
