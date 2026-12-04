import { NextResponse, type NextRequest } from "next/server";
import { hasAdminSession } from "@/lib/admin-auth";

const publicAdminPages = new Set([
  "/admin",
  "/admin/pilots/default/demo",
  "/admin/pilots/default/preview",
]);

export function proxy(request: NextRequest) {
  // The cross-site navigation cannot carry the Strict admin cookie. The
  // return shell reads no admin data and invokes a protected same-origin route.
  if (request.nextUrl.pathname === "/admin/payments/kredal/return") {
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }
  if (publicAdminPages.has(request.nextUrl.pathname) || hasAdminSession(request)) {
    return NextResponse.next();
  }
  const response = NextResponse.redirect(new URL("/admin", request.url), 303);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: "/admin/:path*" };
