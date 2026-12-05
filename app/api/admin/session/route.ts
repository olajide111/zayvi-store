import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ADMIN_COOKIE, ADMIN_SESSION_MAX_AGE, createAdminSession } from "@/lib/admin-auth";
import { adminLoginThrottle, clientKey } from "@/lib/login-throttle";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const { hasAdminSession } = await import("@/lib/admin-auth");
  return NextResponse.json({ authenticated: hasAdminSession(request) });
}

export async function POST(request: NextRequest) {
  const configuredPassword = process.env.ZAYVI_ADMIN_PASSWORD;
  if (!configuredPassword) {
    return NextResponse.json({ error: "Admin access is not configured yet." }, { status: 503 });
  }

  // Wrong tries are limited per address (lib/login-throttle.ts, group audit 5 Dec 2026).
  const who = clientKey(request.headers);
  const wait = adminLoginThrottle.retryAfterMs(who);
  if (wait > 0) {
    return NextResponse.json(
      { error: "Too many wrong passwords. Try again later." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(wait / 1000)) } }
    );
  }

  let password = "";
  try {
    const body = await request.json();
    password = typeof body.password === "string" ? body.password : "";
  } catch {
    return NextResponse.json({ error: "Enter your admin password." }, { status: 400 });
  }

  const expected = Buffer.from(configuredPassword);
  const supplied = Buffer.from(password);
  if (!password || expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    adminLoginThrottle.fail(who);
    return NextResponse.json({ error: "Incorrect password." }, { status: 401 });
  }
  adminLoginThrottle.succeed(who);

  const response = NextResponse.json({ success: true });
  response.cookies.set(ADMIN_COOKIE, createAdminSession(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: ADMIN_SESSION_MAX_AGE,
  });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(ADMIN_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
  return response;
}
