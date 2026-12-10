import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { CjError, type FetchLike } from "@/lib/discovery/live/cj";
import { checkCjFulfilment, parseCjFulfilmentRequest } from "@/lib/discovery/live/cj-fulfilment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);
  const key = process.env.ZAYVI_CJ_API_KEY;
  if (!key) return noStore({ error: "CJ Dropshipping is not connected." }, 503);
  const input = parseCjFulfilmentRequest(await request.json().catch(() => null));
  if (!input) return noStore({ error: "Choose a valid CJ product or a variant and shipping route." }, 400);
  try {
    return noStore(await checkCjFulfilment(key, input, fetch as unknown as FetchLike));
  } catch (error) {
    if (error instanceof CjError) return noStore({ error: error.message }, error.statusCode);
    return noStore({ error: "Could not check CJ stock or shipping." }, 502);
  }
}
