import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { interestToCsv, parseInterestOverview } from "@/lib/storefront-interest-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Admin only: who asked to be told when the store opens (totals plus the latest 500).
// Add ?format=csv to download the same rows as a spreadsheet file.
export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }
  const result = await callZayviAwsApi("/storefront-interest");
  const overview = result.ok ? parseInterestOverview(result.data) : null;
  if (!overview) {
    return NextResponse.json({ error: "Sign-ups could not be loaded." }, { status: 503 });
  }
  if (request.nextUrl.searchParams.get("format") === "csv") {
    return new NextResponse(interestToCsv(overview.latest), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="storefront-sign-ups.csv"',
        "cache-control": "no-store",
      },
    });
  }
  return NextResponse.json(overview);
}
