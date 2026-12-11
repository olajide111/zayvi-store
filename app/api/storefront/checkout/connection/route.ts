import { NextRequest, NextResponse } from "next/server";
import { resolveCheckoutConnection } from "@/lib/checkout-connection";
import { storeIdForHost } from "@/lib/store-payment-scope";
import { loadActiveKredalTestConnection } from "@/lib/kredal-test-checkout";
import { storefrontApiMarket } from "@/lib/storefront-market-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public, read-only: says whether this store can take payment for a market. Never returns provider details or secrets. */
export async function GET(request: NextRequest) {
  const selection = await storefrontApiMarket(request.nextUrl.searchParams.get("market"));
  if (selection.error) return selection.error;
  const connection = await resolveCheckoutConnection(selection.market as "GB" | "NG", { storeId: storeIdForHost(request.headers.get("host")), loadKredalConnection: loadActiveKredalTestConnection });
  return NextResponse.json(
    connection.available ? { available: true } : { available: false, message: connection.message },
    { headers: { "cache-control": "no-store" } },
  );
}
