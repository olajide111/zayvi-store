import { NextRequest, NextResponse } from "next/server";
import { ADMIN_COOKIE, ADMIN_SESSION_MAX_AGE, createAdminSession, hasAdminSession, legacyAdminSignInEnabled } from "@/lib/admin-auth";
import { clearAdminStaffCookies } from "@/lib/admin-staff-auth";
import { adminLoginLimiter, attemptAdminLogin } from "@/lib/admin-login-guard";
import { ADMIN_WRONG_PASSWORD, adminTooManyAttemptsMessage } from "@/lib/admin-sign-in";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return NextResponse.json({ authenticated: hasAdminSession(request) });
}

export async function POST(request: NextRequest) {
  const configuredPassword = process.env.ZAYVI_ADMIN_PASSWORD;
  if (!legacyAdminSignInEnabled() || !configuredPassword) {
    return NextResponse.json({ error: "Admin access is not configured yet." }, { status: 503 });
  }

  let password = "";
  try {
    const body = await request.json();
    password = typeof body.password === "string" ? body.password : "";
  } catch {
    return NextResponse.json({ error: "Enter your admin password." }, { status: 400 });
  }

  // Constant-time digest comparison plus per-client and global failure limits.
  const outcome = await attemptAdminLogin(request, password, configuredPassword, { limiter: adminLoginLimiter });
  if (outcome.status === "locked") {
    return NextResponse.json(
      { error: adminTooManyAttemptsMessage(outcome.retryAfterSeconds), retryAfter: outcome.retryAfterSeconds },
      { status: 429, headers: { "Retry-After": String(outcome.retryAfterSeconds), "Cache-Control": "no-store" } },
    );
  }
  if (outcome.status !== "ok") {
    return NextResponse.json({ error: ADMIN_WRONG_PASSWORD }, { status: 401 });
  }

  const session = createAdminSession();
  if (!session) return NextResponse.json({ error: "Admin access is not configured yet." }, { status: 503 });

  const response = NextResponse.json({ success: true });
  clearAdminStaffCookies(response);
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
  clearAdminStaffCookies(response);
  response.cookies.set(ADMIN_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
  return response;
}
