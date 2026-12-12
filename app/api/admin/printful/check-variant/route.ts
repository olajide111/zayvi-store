import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { CHECK_RECIPIENTS, mappingBySku } from "@/lib/hammy-fulfilment-map";
import { candidateBySku } from "@/lib/hammy-candidates";
import {
  PrintfulError,
  estimatePrintfulCosts,
  getPrintfulShippingRates,
  getPrintfulVariant,
  type PrintfulCostEstimate,
  type PrintfulFetch,
  type PrintfulShippingRate,
  type PrintfulVariantInfo,
} from "@/lib/printful/printful";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const noStore = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Read-only check of one mapped Hammy variant: is it available, what Printful would charge to make it,
 * the shipping options with delivery times, and the cost estimate for the real artwork. Only SKUs in Hammy's
 * mapping are accepted. No order is created, confirmed or paid.
 */
export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);
  const token = process.env.PRINTFUL_API_TOKEN;
  if (!token) return noStore({ configured: false, error: "Printful is not connected yet. Add PRINTFUL_API_TOKEN to this environment." }, 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStore({ error: "Send the SKU and market as JSON." }, 400);
  }
  const input = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const mapping = typeof input.sku === "string" ? mappingBySku(input.sku) ?? candidateBySku(input.sku) : undefined;
  if (!mapping) return noStore({ error: "That SKU is not in Hammy's Printful mapping." }, 404);
  const market = input.market === "NG" ? "NG" : input.market === "GB" ? "GB" : null;
  if (!market) return noStore({ error: "Market must be GB or NG." }, 400);

  const doFetch = fetch as unknown as PrintfulFetch;
  const recipient = CHECK_RECIPIENTS[market];
  const items = [{ variantId: mapping.printfulVariantId, quantity: 1, fileUrl: mapping.artworkUrl, placement: mapping.placement }];
  const problems: string[] = [];
  const attempt = async <T,>(label: string, run: () => Promise<T>): Promise<T | null> => {
    try {
      return await run();
    } catch (error) {
      problems.push(`${label}: ${error instanceof PrintfulError ? error.message : "could not be read."}`);
      return null;
    }
  };

  const variant: PrintfulVariantInfo | null = await attempt("Variant", () => getPrintfulVariant(token, mapping.printfulVariantId, doFetch));
  const shipping: PrintfulShippingRate[] | null = await attempt("Shipping", () => getPrintfulShippingRates(token, recipient, items, doFetch));
  const estimate: PrintfulCostEstimate | null = await attempt("Cost estimate", () => estimatePrintfulCosts(token, recipient, items, doFetch));

  return noStore({
    sku: mapping.sku,
    market,
    checkedAt: new Date().toISOString(),
    printfulVariantId: mapping.printfulVariantId,
    variant,
    shipping: shipping ?? [],
    estimate,
    problems,
  });
}
