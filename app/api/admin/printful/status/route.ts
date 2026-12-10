import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { PrintfulError, checkPrintfulConnection, type PrintfulFetch } from "@/lib/printful/printful";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Read-only: says whether the Printful token is present and works. Never returns the token. */
export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);
  const token = process.env.PRINTFUL_API_TOKEN;
  if (!token) return noStore({ configured: false, error: "Printful is not connected yet. Add PRINTFUL_API_TOKEN to this environment." }, 503);
  try {
    const { storeName } = await checkPrintfulConnection(token, fetch as unknown as PrintfulFetch);
    return noStore({ configured: true, connected: true, storeName });
  } catch (error) {
    if (error instanceof PrintfulError) return noStore({ configured: true, connected: false, error: error.message }, error.statusCode);
    return noStore({ configured: true, connected: false, error: "Could not check Printful." }, 502);
  }
}
