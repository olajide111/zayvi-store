import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { PrintfulError, getPrintfulOrder, type PrintfulFetch } from "@/lib/printful/printful";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Read-only: shows one Printful order (status, items, artwork files and placement). Never confirms or pays. */
export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);
  const token = process.env.PRINTFUL_API_TOKEN;
  if (!token) return noStore({ configured: false, error: "Printful is not connected yet. Add PRINTFUL_API_TOKEN to this environment." }, 503);
  const raw = request.nextUrl.searchParams.get("id") ?? "";
  if (!/^\d{1,12}$/.test(raw)) return noStore({ error: "Send the Printful order number as ?id=." }, 400);
  try {
    return noStore({ order: await getPrintfulOrder(token, Number(raw), fetch as unknown as PrintfulFetch) });
  } catch (error) {
    if (error instanceof PrintfulError) return noStore({ error: error.message }, error.statusCode);
    return noStore({ error: "Could not read the order from Printful." }, 502);
  }
}
