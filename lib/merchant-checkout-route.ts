import { parseMerchantCheckoutProduct } from "./merchant-first-product";

export function merchantCheckoutRoute(market: unknown, selection: unknown, firstMarket?: unknown) {
  if (market !== undefined && market !== "GB" && market !== "NG") return { kind: "select-market" } as const;
  if (selection !== undefined) {
    const productId = parseMerchantCheckoutProduct(selection);
    if (!productId || (market !== "GB" && market !== "NG")) return { kind: "select-product", market } as const;
    return { kind: "checkout", market, productId, sample: false } as const;
  }
  if (market === "GB") return { kind: "checkout", market, sample: true } as const;
  if (market === "NG") return { kind: "checkout", market, sample: false } as const;
  return firstMarket === "GB" || firstMarket === "NG"
    ? { kind: "checkout", market: firstMarket, sample: false } as const
    : { kind: "select-market" } as const;
}
