import { NextResponse, type NextRequest } from "next/server";
import { hasAdminSession } from "@/lib/admin-auth";

const publicAdminPages = new Set([
  "/admin",
  "/admin/pilots/default/demo",
  "/admin/pilots/default/preview",
]);

export function proxy(request: NextRequest) {
  if (publicAdminPages.has(request.nextUrl.pathname) || hasAdminSession(request)) {
    return NextResponse.next();
  }
  const response = NextResponse.redirect(new URL("/admin", request.url), 303);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: "/admin/:path*" };
