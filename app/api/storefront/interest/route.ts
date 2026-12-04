import { NextRequest, NextResponse } from "next/server";

import { callZayviAwsApi } from "@/lib/aws-api";
import { parseStorefrontInterest } from "@/lib/storefront-interest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// "Tell me when it opens". Public on purpose: it only stores an email the visitor
// typed, after they tick a consent box. Preview only until the owner turns it on for production.
export async function POST(request: NextRequest) {
  if (process.env.VERCEL_ENV === "production") {
    return NextResponse.json({ error: "Sign-ups are not open here yet." }, { status: 503 });
  }

  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Sign-up must come from this site." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = parseStorefrontInterest(body);
  if (!parsed) {
    return NextResponse.json({ error: "Enter a valid email address and tick the box to be contacted." }, { status: 400 });
  }

  const result = await callZayviAwsApi("/storefront-interest", {
    method: "POST",
    // Send only the fields we validated, never the raw body.
    body: { email: parsed.email, market: parsed.market, consent: true },
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.status === 429 ? "Sign-ups are full for now." : "Sign-ups are unavailable right now. Please try again later." },
      { status: result.status === 429 ? 429 : 503 }
    );
  }
  return NextResponse.json({ saved: true });
}
