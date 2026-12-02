import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

export const ADMIN_COOKIE = "zayvi_admin_session";
export const ADMIN_SESSION_MAX_AGE = 12 * 60 * 60;

function sign(timestamp: string) {
  const secret = process.env.ZAYVI_UPLOAD_SECRET;
  const password = process.env.ZAYVI_ADMIN_PASSWORD;
  if (!secret || !password) return null;
  const key = createHmac("sha256", secret).update("zayvi:admin-session:v2\0").update(password).digest();
  return createHmac("sha256", key).update(timestamp).digest("hex");
}

export function createAdminSession() {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = sign(timestamp);
  return signature ? `${timestamp}.${signature}` : null;
}

export function hasAdminSession(request: NextRequest) {
  const sessions = request.cookies.getAll(ADMIN_COOKIE);
  return sessions.length === 1 && isAdminSessionCookieValid(sessions[0].value);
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
