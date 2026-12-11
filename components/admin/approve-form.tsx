import ProfitSummary from "@/components/admin/ProfitSummary";
import type { DialogField, FormRequest } from "@/components/admin/useAdminDialog";
import type { MarketCostSettings } from "@/lib/discovery/cost-settings";
import { CompetitorLine } from "@/components/admin/CompetitorLine";
import { DEFAULT_TIKTOK_MARKUP, priceBreakdown, priceForMargin, priceForProfit, pricingInputsFor, tiktokRulePrice, tiktokRuleProblems } from "@/lib/discovery/pricing";

/**
 * The approve pop-up. With saved Cost settings it shows exactly what you keep per sale and lets
 * you start from the price, the profit or the margin you want (typing one fills in the other two).
 * Without them it falls back to a plain price box. Approving still only adds the product to the
 * catalogue in pending review.
 */
export function buildApproveForm(input: {
  name: string;
  currency: string;
  unitCost: number | null;
  settings: MarketCostSettings | undefined;
  isPossibleDuplicate: boolean;
}): FormRequest {
  const { currency, unitCost, settings } = input;
  const inputs = settings && unitCost !== null && unitCost > 0 ? pricingInputsFor(settings, unitCost, currency) : null;
  const decimals = currency === "NGN" ? 0 : 2;
  const num = (value: string | undefined) => ((value ?? "").trim() === "" ? NaN : Number(value));
  const fmt = (value: number, places: number) => String(Number(value.toFixed(places)));

  // Start from your planned multiple of the supplier cost (Cost settings), else the old 1.5x.
  const startPrice = unitCost === null ? null : Number((unitCost * (inputs && settings ? settings.priceMultiplier : 1.5)).toFixed(decimals));
  const startBreakdown = inputs && startPrice !== null ? priceBreakdown(inputs, startPrice) : null;

  const priceField: DialogField = {
    name: "price",
    label: `Customer price (${currency})`,
    initial: startPrice === null ? "" : String(startPrice),
    required: true,
    inputMode: "decimal",
    validate: (value) => (Number.isFinite(Number(value)) && Number(value) >= 0 ? null : "Enter a price of zero or more, like 12.50."),
  };
  const helperFields: DialogField[] = inputs
    ? [
        {
          name: "profit",
          label: `Or: profit I want to keep per sale (${currency})`,
          initial: startBreakdown ? fmt(startBreakdown.profit, 2) : "",
          inputMode: "decimal",
          hint: "Type this and the price above is worked out for you.",
          validate: (value) => (value.trim() === "" || Number.isFinite(Number(value)) ? null : "Enter a number, like 3.50."),
        },
        {
          name: "margin",
          label: "Or: margin I want (% of the price)",
          initial: startBreakdown ? fmt(startBreakdown.marginPercent, 1) : "",
          inputMode: "decimal",
          hint: "For example 40 means you keep 40p of every £1 charged.",
          validate: (value) => (value.trim() === "" || Number.isFinite(Number(value)) ? null : "Enter a number, like 40."),
        },
      ]
    : [];

  // Optional: what a similar product sells for elsewhere, to see where this price sits.
  const competitorField: DialogField = {
    name: "competitor",
    label: `Optional: price of a similar product elsewhere (${currency})`,
    initial: "",
    inputMode: "decimal",
    hint: "Look on Amazon, eBay or TikTok. Not saved; it only shows how your price compares.",
    validate: (value) => (value.trim() === "" || (Number.isFinite(Number(value)) && Number(value) > 0) ? null : "Enter a price above zero, like 8.99."),
  };

  // Optional: for a product found on TikTok. Sets the price to the posted price times your markup (default 1.25).
  const markup = settings?.tiktokMarkup ?? DEFAULT_TIKTOK_MARKUP;
  const tiktokField: DialogField = {
    name: "tiktok",
    label: `Optional: TikTok posted price (${currency})`,
    initial: "",
    inputMode: "decimal",
    hint: `Type it and the price above becomes the posted price times ${markup}. Not a currency conversion. Your supplier cost must be below the posted price.`,
    validate: (value) => (value.trim() === "" || (Number.isFinite(Number(value)) && Number(value) > 0) ? null : "Enter a price above zero, like 14.99."),
  };

  return {
    title: `Approve ${input.name}`,
    detail: "Set your customer price. The product is added to the catalogue in pending review. It is not published.",
    fields: [
      priceField,
      ...helperFields,
      ...(inputs ? [tiktokField] : []),
      competitorField,
      {
        name: "note",
        label: "Approval note",
        required: input.isPossibleDuplicate,
        multiline: true,
        hint: input.isPossibleDuplicate ? "Required because this looks like a duplicate." : undefined,
      },
    ],
    derive: inputs
      ? (changed, values) => {
          let price: number | null = null;
          if (changed === "price") price = num(values.price);
          else if (changed === "profit") price = priceForProfit(inputs, num(values.profit));
          else if (changed === "margin") price = priceForMargin(inputs, num(values.margin));
          else if (changed === "tiktok") price = tiktokRulePrice(num(values.tiktok), markup, decimals);
          else return null;
          if (price === null || !Number.isFinite(price) || price < 0) return null;
          const result = priceBreakdown(inputs, price);
          const out: Record<string, string> = {};
          if (changed !== "price") out.price = fmt(price, decimals);
          if (changed !== "profit") out.profit = fmt(result.profit, 2);
          if (changed !== "margin") out.margin = fmt(result.marginPercent, 1);
          return out;
        }
      : undefined,
    summary:
      inputs && settings
        ? (values) => {
            const price = num(values.price);
            const vatText = settings.vatPercent ? `, VAT ${settings.vatPercent}%` : "";
            return (
              <>
                <ProfitSummary
                  breakdown={Number.isFinite(price) && price >= 0 ? priceBreakdown(inputs, price) : null}
                  currency={currency}
                  settingsLine={`Uses your Cost settings: shipping ${settings.shippingPerOrder}, packing ${settings.fulfilmentPerOrder}, payment fee ${settings.paymentFeePercent}% + ${settings.paymentFixedFee}${vatText}.`}
                />
                {unitCost !== null && tiktokRuleProblems(num(values.tiktok), unitCost).map((problem) => (
                  <p key={problem} role="alert" className="mt-3 rounded-xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">{problem}</p>
                ))}
                <CompetitorLine price={price} competitor={num(values.competitor)} inputs={inputs} currency={currency} />
              </>
            );
          }
        : (values) => (
            <>
              <p className="mt-4 text-sm text-[#52635b]">
                Save Cost settings for this market on the Discovery ranking page to see exactly what you keep from each sale here.
              </p>
              <CompetitorLine price={num(values.price)} competitor={num(values.competitor)} inputs={null} currency={currency} />
            </>
          ),
    submitLabel: "Approve",
  };
}
