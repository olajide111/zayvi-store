import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server.js";
import {
  ADMIN_STAFF_ATTEMPT_AGE, ADMIN_STAFF_ATTEMPT_COOKIE, ADMIN_STAFF_CALLBACK, ADMIN_STAFF_COOKIE,
  adminCookieValue, createAdminStaffAttempt, createAdminStaffSession, readAdminStaffAttempt, readAdminStaffConfig,
  readAdminStaffSession,
} from "./admin-staff";
import { ADMIN_COOKIE } from "./admin-auth";
import { createOwnerTokenVerifier } from "./owner-identity";
import { cognitoHostedOrigin } from "./owner-login";

const options = { secure: true, httpOnly: true, sameSite: "lax", path: "/" } as const;
const responseHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const token = () => randomBytes(32).toString("base64url");

function redirectTo(url: string | URL) {
  return NextResponse.redirect(url, { status: 303, headers: responseHeaders });
}

export function startAdminStaffLogin(request: NextRequest) {
  const config = readAdminStaffConfig();
  if (!config || request.nextUrl.origin !== config.origin || request.headers.get("origin") !== config.origin) {
    return new NextResponse("Staff sign-in is unavailable.", { status: 403, headers: responseHeaders });
  }

  const attempt = { state: token(), nonce: token(), verifier: token() };
  const authorize = new URL("/oauth2/authorize", cognitoHostedOrigin(config.domainPrefix));
  authorize.search = new URLSearchParams({
    response_type: "code", client_id: config.clientId, redirect_uri: config.origin + ADMIN_STAFF_CALLBACK,
    scope: "openid", state: attempt.state, nonce: attempt.nonce, prompt: "login",
    code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"), code_challenge_method: "S256",
  }).toString();
  const result = redirectTo(authorize);
  result.cookies.set(ADMIN_STAFF_ATTEMPT_COOKIE, createAdminStaffAttempt(config, attempt), { ...options, maxAge: ADMIN_STAFF_ATTEMPT_AGE });
  return result;
}

export async function completeAdminStaffLogin(request: NextRequest) {
  const config = readAdminStaffConfig();
  if (!config || request.nextUrl.origin !== config.origin) {
    return new NextResponse("Staff sign-in is unavailable.", { status: 403, headers: responseHeaders });
  }

  const finish = (path: string) => {
    const result = redirectTo(new URL(path, config.origin));
    result.cookies.set(ADMIN_STAFF_ATTEMPT_COOKIE, "", { ...options, maxAge: 0 });
    return result;
  };
  const failure = () => finish("/admin?staff=failed");
  const attempt = readAdminStaffAttempt(config, adminCookieValue(request.cookies, ADMIN_STAFF_ATTEMPT_COOKIE));
  const { searchParams } = request.nextUrl;
  const codes = searchParams.getAll("code");
  const states = searchParams.getAll("state");
  if (!attempt || searchParams.has("error") || codes.length !== 1 || states.length !== 1 ||
    states[0] !== attempt.state || !/^[A-Za-z0-9_-]{1,1024}$/.test(codes[0])) return failure();

  try {
    const response = await fetch(new URL("/oauth2/token", cognitoHostedOrigin(config.domainPrefix)), {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        grant_type: "authorization_code", code: codes[0], client_id: config.clientId,
        redirect_uri: config.origin + ADMIN_STAFF_CALLBACK, code_verifier: attempt.verifier,
      }),
    });
    if (!response.ok) return failure();
    const payload = await response.json();
    if (typeof payload?.access_token !== "string" || typeof payload?.id_token !== "string") return failure();

    const verifier = createOwnerTokenVerifier({ userPoolId: config.poolId, clientId: config.clientId, requiredScopes: ["openid"] });
    const access = await verifier.verifyAccessTokenSession(payload.access_token);
    const identity = await verifier.verifyIdToken(payload.id_token, attempt.nonce, payload.access_token, access.session);
    if (!access.authenticatorMfa || !identity.authenticatorMfa) return failure();
    const account = config.accounts.get(access.session.subject.toLowerCase());
    const session = createAdminStaffSession(config, access.session.subject, Math.min(access.expiresAt, identity.expiresAt));
    if (!account || !session) return failure();

    const result = finish(account.role === "owner" ? "/admin/dashboard" : "/admin/staff");
    result.cookies.set(ADMIN_STAFF_COOKIE, session.cookie, { ...options, maxAge: session.ttl });
    result.cookies.set(ADMIN_COOKIE, "", { ...options, maxAge: 0 });
    return result;
  } catch {
    return failure();
  }
}

export function signOutAdminStaff(request: NextRequest) {
  const config = readAdminStaffConfig();
  if (!config || !readAdminStaffSession(request.cookies, config) ||
    request.nextUrl.origin !== config.origin || request.headers.get("origin") !== config.origin) {
    return new NextResponse("Sign-out is unavailable.", { status: 403, headers: responseHeaders });
  }
  const result = redirectTo(new URL("/admin?staff=signed-out", config.origin));
  clearAdminStaffCookies(result);
  return result;
}

export function clearAdminStaffCookies(response: NextResponse) {
  response.cookies.set(ADMIN_STAFF_COOKIE, "", { ...options, maxAge: 0 });
  response.cookies.set(ADMIN_STAFF_ATTEMPT_COOKIE, "", { ...options, maxAge: 0 });
}
