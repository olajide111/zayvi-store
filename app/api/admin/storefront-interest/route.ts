import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Admin only: who asked to be told when the store opens (totals plus the latest 500).
export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }
  const result = await callZayviAwsApi("/storefront-interest");
  if (!result.ok) {
    return NextResponse.json({ error: "Sign-ups could not be loaded." }, { status: 503 });
  }
  return NextResponse.json(result.data);
}
