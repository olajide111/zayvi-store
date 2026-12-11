import { NextRequest, NextResponse } from "next/server";
import { attemptAdminLogin, createMemoryAdminLoginLimiter } from "@/lib/admin-login-guard";
import {
  HAMMY_REVIEW_COOKIE,
  HAMMY_REVIEW_NOINDEX,
  HAMMY_REVIEW_SESSION_SECONDS,
  createHammyReviewSession,
  hammyReviewCode,
  isHammyReviewHost,
} from "@/lib/hammy-review-access";

export const runtime = "nodejs";

// Its own failure counters, separate from the admin sign-in, with the same limits and delay.
const reviewLimiter = createMemoryAdminLoginLimiter();

function to(request: NextRequest, path: string) {
  const response = NextResponse.redirect(new URL(path, request.url), 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", HAMMY_REVIEW_NOINDEX);
  return response;
}

// Reached only through the proxy on the review hostname.
export async function POST(request: NextRequest) {
  if (!isHammyReviewHost(request.headers.get("host"))) return new NextResponse("Not found", { status: 404 });
  const expected = hammyReviewCode();
  if (!expected) return to(request, "/gate?error=unavailable");

  const form = await request.formData().catch(() => null);
  const attempt = form?.get("code");
  if (typeof attempt !== "string" || attempt.length === 0 || attempt.length > 200) return to(request, "/gate?error=wrong");

  const outcome = await attemptAdminLogin(request, attempt, expected, { limiter: reviewLimiter });
  if (outcome.status === "locked") return to(request, "/gate?error=locked");
  if (outcome.status !== "ok") return to(request, "/gate?error=wrong");

  const session = createHammyReviewSession();
  if (!session) return to(request, "/gate?error=unavailable");
  const response = to(request, "/");
  response.cookies.set(HAMMY_REVIEW_COOKIE, session, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: HAMMY_REVIEW_SESSION_SECONDS,
  });
  return response;
}
