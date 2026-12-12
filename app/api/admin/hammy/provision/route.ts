import { NextRequest, NextResponse } from "next/server";
import { hasAdminSession } from "@/lib/admin-auth";
import { callZayviAwsApi } from "@/lib/aws-api";
import { buildHammyCatalogueSeed } from "@/lib/hammy-store-catalogue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Staff action: create Hammy's own store and catalogue (UK, GBP) in the shared backend. Safe to run again.
 * It never changes Ola's store or products, and it does not turn on checkout or payment for Hammy.
 */
export async function POST(request: NextRequest) {
  if (!hasAdminSession(request)) return noStore({ error: "Unauthorised" }, 401);
  if (process.env.VERCEL_ENV === "production") return noStore({ error: "Not available in production." }, 503);
  const result = await callZayviAwsApi("/stores/hammy/provision", { method: "POST", body: buildHammyCatalogueSeed() });
  if (!result.ok) {
    const error = (result.data as { error?: unknown } | null)?.error;
    return noStore({ error: typeof error === "string" ? error : "Could not set up the Hammy store." }, result.status || 502);
  }
  return noStore(result.data);
}
