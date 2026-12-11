import { NextRequest, NextResponse } from "next/server";

import { hasAdminSession } from "@/lib/admin-auth";
import { PrintfulError, cleanPrintfulDraft, createPrintfulDraft, type PrintfulFetch } from "@/lib/printful/printful";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Creates one DRAFT order at Printful. A draft is not paid and not produced. This never confirms. */
export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);
  const token = process.env.PRINTFUL_API_TOKEN;
  if (!token) return noStore({ error: "Printful is not connected yet. Add PRINTFUL_API_TOKEN to this environment.", configured: false }, 503);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStore({ error: "Send the order as JSON." }, 400);
  }
  const checked = cleanPrintfulDraft(body);
  if (!checked.ok) return noStore({ error: checked.error }, 400);

  try {
    const created = await createPrintfulDraft(token, checked.order, fetch as unknown as PrintfulFetch);
    return noStore({ created, confirmed: false });
  } catch (error) {
    if (error instanceof PrintfulError) return noStore({ error: error.message }, error.statusCode);
    return noStore({ error: "Could not create the draft at Printful." }, 502);
  }
}
