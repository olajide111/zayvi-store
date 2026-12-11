import { NextResponse, type NextRequest } from "next/server";
import { hasAdminSession } from "@/lib/admin-auth";
import { canReviewSellerSourcing } from "@/lib/admin-staff";
import { readAdminStaffSession } from "@/lib/admin-staff";
import {
  HAMMY_REVIEW_COOKIE,
  HAMMY_REVIEW_NOINDEX,
  isHammyReviewAsset,
  isHammyReviewHost,
  isHammyReviewSessionValid,
} from "@/lib/hammy-review-access";

const publicAdminPages = new Set([
  "/admin",
  "/admin/pilots/default/demo",
  "/admin/pilots/default/preview",
]);

function hammyReviewProxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const secured = (response: NextResponse) => {
    response.headers.set("X-Robots-Tag", HAMMY_REVIEW_NOINDEX);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  };
  const notFound = () => secured(new NextResponse("Not found", { status: 404 }));
  const rewrite = (path: string) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    return secured(NextResponse.rewrite(url));
  };

  // Gate and sign-in only. Everything else on this hostname is the shop or a shop image: no admin, API, orders, payments or checkout.
  if (pathname === "/robots.txt") return rewrite("/hammy-review/robots.txt");
  if (pathname === "/gate" && request.method === "GET") return rewrite("/hammy-review/gate");
  if (pathname === "/access" && request.method === "POST") return rewrite("/hammy-review/access");

  const signedIn = isHammyReviewSessionValid(request.cookies.get(HAMMY_REVIEW_COOKIE)?.value);
  const method = request.method;
  const shopPath = pathname === "/" || pathname === "/admin/pilots/hammy/preview";
  const asset = isHammyReviewAsset(pathname);
  if (method !== "GET" && method !== "HEAD") return notFound();
  if (!shopPath && !asset) return notFound();
  if (!signedIn) {
    if (asset) return secured(new NextResponse("Access code required", { status: 401 }));
    return secured(NextResponse.redirect(new URL("/gate", request.url), 303));
  }
  return asset ? secured(NextResponse.next()) : rewrite("/hammy-review");
}

export function proxy(request: NextRequest) {
  if (isHammyReviewHost(request.headers.get("host"))) return hammyReviewProxy(request);

  const { pathname } = request.nextUrl;
  // The review pages exist only for the review hostname.
  if (pathname === "/hammy-review" || pathname.startsWith("/hammy-review/")) return new NextResponse("Not found", { status: 404 });
  if (!pathname.startsWith("/admin")) return NextResponse.next();

  if (publicAdminPages.has(pathname) || hasAdminSession(request)) {
    return NextResponse.next();
  }
  const staff = readAdminStaffSession(request.cookies);
  if (staff && (pathname === "/admin/staff" ||
    (pathname === "/admin/staff/sourcing" && canReviewSellerSourcing(staff.role)))) return NextResponse.next();
  const response = NextResponse.redirect(new URL(staff ? "/admin/staff" : "/admin", request.url), 303);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

// Run on every page and API request except Next's static files, so the review hostname can be locked down completely.
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
