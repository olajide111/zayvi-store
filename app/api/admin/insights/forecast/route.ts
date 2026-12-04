import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { loadForecastTrends } from "@/lib/insights/forecast-trends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Admin-only, read-only weekly order history and forecast per currency.
 * It reads the same AWS endpoints as the Orders and Sales Analytics pages
 * (GET only) and returns weekly totals: no customer names or emails, and
 * nothing is saved or changed.
 */
export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  const result = await loadForecastTrends(
    { get: (path) => callZayviAwsApi(path) },
    { now: new Date().toISOString() }
  );

  return NextResponse.json(result.body, {
    status: result.status,
    headers: { "cache-control": "no-store" },
  });
}
