import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { loadAdminDiscoveryRanking } from "@/lib/discovery/admin-ranking";
import { isDiscoveryMarket } from "@/lib/discovery/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Admin-only, read-only ranking of existing discovery candidates.
 * It reads the same AWS records as its sibling routes and changes nothing:
 * approval and rejection stay on /api/admin/discovery/candidates/[id]/*.
 */
export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  const marketParam = request.nextUrl.searchParams.get("market");
  if (marketParam !== null && marketParam !== "" && !isDiscoveryMarket(marketParam)) {
    return NextResponse.json({ error: "market must be GB or NG." }, { status: 400 });
  }

  const result = await loadAdminDiscoveryRanking(
    { get: (path) => callZayviAwsApi(path) },
    { market: isDiscoveryMarket(marketParam) ? marketParam : undefined, now: new Date().toISOString() }
  );

  return NextResponse.json(result.body, {
    status: result.status,
    headers: { "cache-control": "no-store" },
  });
}
