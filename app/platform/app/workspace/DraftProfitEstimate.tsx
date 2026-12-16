"use client";

import { useState } from "react";
import { priceBreakdown, priceForMargin, type PricingInputs } from "@/lib/discovery/pricing";
import { marketCurrency, type DiscoveryMarket } from "@/lib/discovery/types";
import workspace from "./workspace.module.css";

const extraCosts = [
  { id: "duty", label: "Duty and landed costs", max: 99_999_999.99 },
  { id: "packing", label: "Packing per sale", max: 99_999_999.99 },
  { id: "fixedFee", label: "Fixed payment fee", max: 99_999_999.99 },
  { id: "feePercent", label: "Payment fee (%)", max: 30 },
  { id: "vatPercent", label: "VAT included in price (%)", max: 40 },
  { id: "returnsPercent", label: "Returns allowance (%)", max: 60 },
  { id: "platformFeePercent", label: "Platform fee (%)", max: 40 },
  { id: "adCostPerOrder", label: "Advertising per sale", max: 99_999_999.99 },
] as const;

type CostField = (typeof extraCosts)[number]["id"];
const maxPrice = 99_999_999.99;

function optionalAmount(value: string | undefined, max = maxPrice) {
  const amount = Number(value ?? "");
  return Number.isFinite(amount) && amount >= 0 && amount <= max ? amount : null;
}

export default function DraftProfitEstimate({ market, price, itemCost, shipping, onApply }: {
  market: DiscoveryMarket;
  price: string;
  itemCost: string;
  shipping: string;
  onApply: (price: string) => void;
}) {
  const [costs, setCosts] = useState<Partial<Record<CostField, string>>>({});
  const [target, setTarget] = useState("");
  const currency = marketCurrency(market);
  const money = new Intl.NumberFormat(market === "GB" ? "en-GB" : "en-NG", { style: "currency", currency });
  const supplierCost = itemCost.trim() ? optionalAmount(itemCost) : null;
  const supplierShipping = optionalAmount(shipping);
  const validCosts = extraCosts.every(({ id, max }) => optionalAmount(costs[id], max) !== null);
  const salePrice = optionalAmount(price);
  const targetMargin = target.trim() ? optionalAmount(target, 99.99) : null;
  const inputs: PricingInputs | null = supplierCost !== null && supplierShipping !== null && validCosts ? {
    cost: supplierCost + Number(costs.duty ?? 0),
    shipping: supplierShipping,
    packing: Number(costs.packing ?? 0),
    fixedFee: Number(costs.fixedFee ?? 0),
    feePercent: Number(costs.feePercent ?? 0),
    vatPercent: Number(costs.vatPercent ?? 0),
    returnsPercent: Number(costs.returnsPercent ?? 0),
    platformFeePercent: Number(costs.platformFeePercent ?? 0),
    adCostPerOrder: Number(costs.adCostPerOrder ?? 0),
    decimals: currency === "NGN" ? 0 : 2,
  } : null;
  const breakdown = inputs ? priceBreakdown(inputs, salePrice ?? 0) : null;
  const targetPrice = inputs && targetMargin !== null ? priceForMargin(inputs, targetMargin) : null;
  const canUseTarget = targetPrice !== null && targetPrice >= 0.01 && targetPrice <= maxPrice;

  return (
    <details className={workspace.draftEstimate}>
      <summary>Estimate product profit</summary>
      <p>Uses the item cost and shipping above in {currency}. Extra costs are used for this estimate only. Blank amounts count as zero.</p>
      <div className={workspace.draftFields}>
        {extraCosts.map(({ id, label, max }) => (
          <label className={workspace.draftField} key={id}>
            {label}
            <input type="text" inputMode="decimal" maxLength={14} placeholder="0"
              value={costs[id] ?? ""}
              aria-invalid={optionalAmount(costs[id], max) === null}
              onChange={event => setCosts({ ...costs, [id]: event.target.value })} />
          </label>
        ))}
        <label className={workspace.draftField}>
          Target margin (%)
          <input type="text" inputMode="decimal" maxLength={5} value={target}
            aria-invalid={target !== "" && targetMargin === null}
            onChange={event => setTarget(event.target.value)} />
        </label>
      </div>
      <div className={workspace.draftEstimateResult} aria-live="polite">
        {!inputs ? <p>Enter a supplier item cost and valid amounts to see the estimate.</p> : (
          <>
            <p>Break-even price <strong>{breakdown?.breakEven == null ? "Unavailable at these rates" : money.format(breakdown.breakEven)}</strong></p>
            {salePrice !== null && salePrice > 0 && breakdown && (
              <p>Profit per sale <strong>{money.format(breakdown.profit)} ({breakdown.marginPercent}%)</strong></p>
            )}
            {target !== "" && <p>Target price <strong>{canUseTarget ? money.format(targetPrice) : "Unavailable at these inputs"}</strong></p>}
          </>
        )}
      </div>
      {canUseTarget && <button type="button" className={workspace.secondaryButton} onClick={() => onApply(targetPrice.toFixed(2))}>Use target price</button>}
    </details>
  );
}

