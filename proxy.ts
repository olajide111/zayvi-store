import { NextResponse, type NextRequest } from "next/server";
import { hasAdminSession } from "@/lib/admin-auth";
import { canReviewSellerSourcing } from "@/lib/admin-staff";
import { readAdminStaffSession } from "@/lib/admin-staff";

const publicAdminPages = new Set([
  "/admin",
  "/admin/pilots/default/demo",
  "/admin/pilots/default/preview",
]);

export function proxy(request: NextRequest) {
  if (publicAdminPages.has(request.nextUrl.pathname) || hasAdminSession(request)) {
    return NextResponse.next();
  }
  const staff = readAdminStaffSession(request.cookies);
  if (staff && (request.nextUrl.pathname === "/admin/staff" ||
    (request.nextUrl.pathname === "/admin/staff/sourcing" && canReviewSellerSourcing(staff.role)))) return NextResponse.next();
  const response = NextResponse.redirect(new URL(staff ? "/admin/staff" : "/admin", request.url), 303);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = { matcher: "/admin/:path*" };
