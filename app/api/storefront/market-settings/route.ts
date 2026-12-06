import { NextResponse } from "next/server";
import { callZayviAwsApi } from "@/lib/aws-api";

export async function GET() {
  const result = await callZayviAwsApi("/storefront-market-settings");
  if (!result.ok) {
    return NextResponse.json(
      { enabledMarkets: ["GB", "NG"], defaultMarket: "GB", showSwitcher: true, source: "fallback" },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
  return NextResponse.json(
    { ...(result.data as object), source: "admin" },
    { headers: { "Cache-Control": "no-store" } }
  );
}
