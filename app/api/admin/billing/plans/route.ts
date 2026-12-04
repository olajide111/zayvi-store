import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { buildAdminBillingOverview } from "@/lib/billing/admin-overview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Admin-only, read-only view of the plan catalogue and the current billing
 * enforcement mode (read from the server environment). Changes nothing.
 */
export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }
  return NextResponse.json(buildAdminBillingOverview(), { headers: { "cache-control": "no-store" } });
}
