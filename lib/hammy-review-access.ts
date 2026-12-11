import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Private review storefront for Hammy (preview only).
 * Visitors reach Hammy's shop on its own hostname behind a shared access code that Ola gives to reviewers.
 * Server only. The code lives in HAMMY_REVIEW_ACCESS_CODE (Vercel Preview environment) and is never in the repo.
 * If the code is not set, every visitor is refused (fail closed).
 */

export const HAMMY_REVIEW_DEFAULT_HOST = "hammy.preview.zayvi.store";
export const HAMMY_REVIEW_COOKIE = "hammy_review";
export const HAMMY_REVIEW_SESSION_SECONDS = 24 * 60 * 60;
export const HAMMY_REVIEW_MIN_CODE_LENGTH = 6;
export const HAMMY_REVIEW_NOINDEX = "noindex, nofollow, noarchive, nosnippet";

type Env = Record<string, string | undefined>;

export function hammyReviewHost(env: Env = process.env) {
  return (env.HAMMY_REVIEW_HOST || HAMMY_REVIEW_DEFAULT_HOST).trim().toLowerCase();
}

/** True only for exactly the review hostname (port and letter case ignored). Look-alike hosts never match. */
export function isHammyReviewHost(hostHeader: string | null | undefined, env: Env = process.env) {
  if (!hostHeader) return false;
  const host = hostHeader.trim().toLowerCase().replace(/:\d+$/, "");
  return host === hammyReviewHost(env);
}

export function hammyReviewCode(env: Env = process.env): string | null {
  const code = env.HAMMY_REVIEW_ACCESS_CODE;
  return typeof code === "string" && code.trim().length >= HAMMY_REVIEW_MIN_CODE_LENGTH ? code.trim() : null;
}

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Constant-time comparison of what the visitor typed with the configured code. */
export function hammyReviewCodeMatches(attempt: string, expected: string) {
  return timingSafeEqual(digest(attempt.trim()), digest(expected));
}

function signature(expires: string, code: string) {
  return createHmac("sha256", code).update("zayvi:hammy-review:v1\0").update(expires).digest("hex");
}

/** A signed cookie value that stops working when it expires or when the access code changes. */
export function createHammyReviewSession(env: Env = process.env, now = Date.now()): string | null {
  const code = hammyReviewCode(env);
  if (!code) return null;
  const expires = String(Math.floor(now / 1000) + HAMMY_REVIEW_SESSION_SECONDS);
  return `${expires}.${signature(expires, code)}`;
}

export function isHammyReviewSessionValid(value: string | undefined, env: Env = process.env, now = Date.now()) {
  const code = hammyReviewCode(env);
  if (!code || !value) return false;
  const [expires, sig, extra] = value.split(".");
  if (extra !== undefined || !expires || !sig || !/^\d{1,12}$/.test(expires) || !/^[0-9a-f]{64}$/.test(sig)) return false;
  if (Number(expires) * 1000 <= now) return false;
  return timingSafeEqual(Buffer.from(signature(expires, code), "hex"), Buffer.from(sig, "hex"));
}

/** The only paths the review hostname serves besides the shop itself: shop images and fonts. */
const PUBLIC_ASSET_PREFIXES = ["/hammy-prints/", "/demo-photos/", "/demo-garments/", "/demo-attire/", "/brand/"];
export const isHammyReviewAsset = (pathname: string) => PUBLIC_ASSET_PREFIXES.some(prefix => pathname.startsWith(prefix));

export { HAMMY_ADMIN_PREVIEW_PATH } from "./hammy-review-path";
