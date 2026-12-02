import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ADMIN_COOKIE, ADMIN_SESSION_MAX_AGE, createAdminSession, hasAdminSession } from "@/lib/admin-auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return NextResponse.json({ authenticated: hasAdminSession(request) });
}

export async function POST(request: NextRequest) {
  const configuredPassword = process.env.ZAYVI_ADMIN_PASSWORD;
  if (!configuredPassword) {
    return NextResponse.json({ error: "Admin access is not configured yet." }, { status: 503 });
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
    return NextResponse.json({ error: "Incorrect password." }, { status: 401 });
  }

  const session = createAdminSession();
  if (!session) return NextResponse.json({ error: "Admin access is not configured yet." }, { status: 503 });

  const response = NextResponse.json({ success: true });
  response.cookies.set(ADMIN_COOKIE, session, {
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
