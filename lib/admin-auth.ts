import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { ADMIN_STAFF_COOKIE, readAdminStaffSession } from "./admin-staff";

export const ADMIN_COOKIE = "zayvi_admin_session";
export const ADMIN_SESSION_MAX_AGE = 12 * 60 * 60;

function sign(timestamp: string) {
  if (!legacyAdminSignInEnabled()) return null;
  const secret = process.env.ZAYVI_UPLOAD_SECRET;
  const password = process.env.ZAYVI_ADMIN_PASSWORD;
  if (!secret || !password) return null;
  const hmac = createHmac("sha256", secret).update("zayvi:admin-session:v2\0").update(password);
  // Optional: changing ZAYVI_ADMIN_SESSION_EPOCH signs every existing admin session out
  // without changing the password. Unset/empty keeps the original key, so sessions stay valid.
  const epoch = process.env.ZAYVI_ADMIN_SESSION_EPOCH;
  if (epoch) hmac.update("\0epoch\0").update(epoch);
  const key = hmac.digest();
  return createHmac("sha256", key).update(timestamp).digest("hex");
}

export function createAdminSession() {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = sign(timestamp);
  return signature ? `${timestamp}.${signature}` : null;
}

export function hasAdminSession(request: NextRequest) {
  return canUseCommerceAdmin(request.cookies);
}

export function canUseCommerceAdmin(cookies: { getAll(name: string): { value: string }[] }) {
  const staffCookie = cookies.getAll(ADMIN_STAFF_COOKIE);
  if (staffCookie.length) return readAdminStaffSession(cookies)?.role === "owner";
  const sessions = cookies.getAll(ADMIN_COOKIE);
  return sessions.length === 1 && isAdminSessionCookieValid(sessions[0].value);
}

export function legacyAdminSignInEnabled() {
  return process.env.ZAYVI_ADMIN_LEGACY_DISABLED !== "true";
}

export function isAdminSessionCookieValid(value: string | undefined) {
  const match = /^(\d{1,12})\.([a-f0-9]{64})$/.exec(value ?? "");
  if (!match || match[0] !== value) return false;

  const [, timestamp, signature] = match;
  const age = Math.floor(Date.now() / 1000) - Number(timestamp);
  if (age < 0 || age >= ADMIN_SESSION_MAX_AGE) return false;

  const expected = sign(timestamp);
  return expected !== null && timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(signature, "hex"));
}
