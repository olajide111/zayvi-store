import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { parseCostSettings, type CostSettings } from "@/lib/discovery/cost-settings";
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

  // Optional owner cost settings (JSON in ?costSettings=) so margin can be estimated.
  // Validated, used for this response only, never stored. Still a read: GET only.
  let costSettings: CostSettings | undefined;
  const rawSettings = request.nextUrl.searchParams.get("costSettings");
  if (rawSettings) {
    let json: unknown;
    try {
      json = JSON.parse(rawSettings);
    } catch {
      return NextResponse.json({ error: "costSettings must be JSON." }, { status: 400 });
    }
    const parsed = parseCostSettings(json);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    costSettings = parsed.settings;
  }
  return rank(request, costSettings);
}

async function rank(request: NextRequest, costSettings: CostSettings | undefined) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }

  const marketParam = request.nextUrl.searchParams.get("market");
  if (marketParam !== null && marketParam !== "" && !isDiscoveryMarket(marketParam)) {
    return NextResponse.json({ error: "market must be GB or NG." }, { status: 400 });
  }

  const result = await loadAdminDiscoveryRanking(
    { get: (path) => callZayviAwsApi(path) },
    { market: isDiscoveryMarket(marketParam) ? marketParam : undefined, now: new Date().toISOString(), costSettings }
  );

  return NextResponse.json(result.body, {
    status: result.status,
    headers: { "cache-control": "no-store" },
  });
}
