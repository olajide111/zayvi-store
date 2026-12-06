import { NextResponse } from "next/server";
import { callZayviAwsApi } from "@/lib/aws-api";

export async function GET() {
  const result = await callZayviAwsApi("/storefront-social-links");
  if (!result.ok) {
    return NextResponse.json({ links: {} }, { headers: { "Cache-Control": "no-store" } });
  }
  const links = (result.data as { links?: unknown } | null)?.links ?? {};
  return NextResponse.json({ links }, { headers: { "Cache-Control": "no-store" } });
}
