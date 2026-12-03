import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

/**
 * Brute-force protection for the shared admin password (POST /api/admin/session).
 * Server only. See docs/team-two/admin-throttle.md.
 *
 * The default store is in memory: on serverless hosting each warm instance keeps
 * its own counters, so this is best effort. A Vercel firewall rate-limit rule on
 * /api/admin/session is the real edge control.
 */

export type AdminLoginLimits = Readonly<Record<
  "maxFailures" | "windowMs" | "baseLockoutMs" | "maxLockoutMs" | "memoryMs" | "globalMaxFailures" | "failureDelayMs" | "maxTrackedClients",
  number
>>;

export const ADMIN_LOGIN_LIMITS: AdminLoginLimits = Object.freeze({
  /** Failed attempts allowed per client within one window before a lockout. */
  maxFailures: 5,
  windowMs: 15 * 60 * 1000,
  /** First lockout length; each further lockout for the same client doubles it. */
  baseLockoutMs: 15 * 60 * 1000,
  maxLockoutMs: 24 * 60 * 60 * 1000,
  /** A client's lockout history is forgotten after this long without failures. */
  memoryMs: 24 * 60 * 60 * 1000,
  /** Failures from all clients together allowed per window (distributed attacks). */
  globalMaxFailures: 100,
  /** Fixed pause added to every failed attempt. Successful sign-ins are never delayed. */
  failureDelayMs: 400,
  /** Upper bound on tracked clients so memory cannot grow without limit. */
  maxTrackedClients: 5_000,
});

export type AdminLimitDecision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/** Same shape could be backed by a durable store later (see the doc for a proposed schema). */
export interface AdminLoginLimiter {
  check(keyHash: string, now: number): AdminLimitDecision;
  recordFailure(keyHash: string, now: number): AdminLimitDecision;
  recordSuccess(keyHash: string): void;
}

type ClientRecord = { windowStart: number; failures: number; lockedUntil: number; lockouts: number; lastFailure: number };

const seconds = (ms: number) => Math.max(1, Math.ceil(ms / 1000));

export function createMemoryAdminLoginLimiter(limits: AdminLoginLimits = ADMIN_LOGIN_LIMITS): AdminLoginLimiter {
  const clients = new Map<string, ClientRecord>();
  const global = { windowStart: 0, failures: 0 };

  function prune(now: number) {
    for (const [key, record] of clients) {
      if (record.lockedUntil <= now && now - record.lastFailure >= limits.memoryMs) clients.delete(key);
    }
    // Map keeps insertion order; recordFailure re-inserts, so the first entries are the stalest.
    while (clients.size >= limits.maxTrackedClients) {
      const oldest = clients.keys().next().value;
      if (oldest === undefined) break;
      clients.delete(oldest);
    }
  }

  function globalDecision(now: number): AdminLimitDecision {
    if (now - global.windowStart >= limits.windowMs) {
      global.windowStart = now;
      global.failures = 0;
    }
    if (global.failures >= limits.globalMaxFailures) {
      return { allowed: false, retryAfterSeconds: seconds(global.windowStart + limits.windowMs - now) };
    }
    return { allowed: true };
  }

  function check(keyHash: string, now: number): AdminLimitDecision {
    const record = clients.get(keyHash);
    if (record && record.lockedUntil > now) return { allowed: false, retryAfterSeconds: seconds(record.lockedUntil - now) };
    return globalDecision(now);
  }

  return {
    check,
    recordFailure(keyHash, now) {
      globalDecision(now);
      global.failures += 1;

      let record = clients.get(keyHash);
      if (record) clients.delete(keyHash);
      else {
        prune(now);
        record = { windowStart: now, failures: 0, lockedUntil: 0, lockouts: 0, lastFailure: now };
      }
      if (now - record.lastFailure >= limits.memoryMs) record.lockouts = 0;
      if (now - record.windowStart >= limits.windowMs || (record.lockedUntil && record.lockedUntil <= now)) {
        record.windowStart = now;
        record.failures = 0;
        record.lockedUntil = 0;
      }
      record.failures += 1;
      record.lastFailure = now;
      if (record.failures >= limits.maxFailures) {
        record.lockouts += 1;
        // Exponential backoff: 15 min, 30 min, 1 h, ... capped at maxLockoutMs.
        const length = Math.min(limits.maxLockoutMs, limits.baseLockoutMs * 2 ** (record.lockouts - 1));
        record.lockedUntil = now + length;
      }
      clients.set(keyHash, record);
      return check(keyHash, now);
    },
    recordSuccess(keyHash) {
      clients.delete(keyHash);
    },
  };
}

/**
 * Identify the client for limiting. Only Vercel's own ingress header is trusted,
 * and only when running on Vercel (VERCEL=1), mirroring lib/merchant-preview-connection.ts.
 * x-forwarded-for and x-real-ip are browser-controllable and are never read.
 * Anywhere else every caller shares one bucket, which fails safe (stricter), not open.
 */
export function identifyAdminClient(request: Request, env: Record<string, string | undefined> = process.env): string {
  if (env.VERCEL !== "1") return "untrusted-connection";
  const address = request.headers.get("x-vercel-forwarded-for")?.trim();
  if (!address || address.includes("%")) return "untrusted-connection";
  const family = isIP(address);
  if (family === 4) return address;
  if (family === 6) return new URL(`http://[${address}]`).hostname.slice(1, -1);
  return "untrusted-connection";
}

// Per-process key: raw addresses are never kept, only an HMAC of them.
const clientKeySecret = randomBytes(32);
export function adminClientKey(identity: string): string {
  return createHmac("sha256", clientKeySecret).update("zayvi-admin-login-v1\0").update(identity).digest("hex");
}

const digest = (value: string) => createHash("sha256").update("zayvi-admin-password-v1\0").update(value, "utf8").digest();

/**
 * Compare fixed-length SHA-256 digests in constant time, so neither the length
 * nor any prefix of the configured password affects timing.
 */
export function adminPasswordMatches(
  supplied: string,
  expected: string,
  compare: (a: Buffer, b: Buffer) => boolean = timingSafeEqual,
): boolean {
  const same = compare(digest(supplied), digest(expected));
  return same && supplied.length > 0;
}

export type AdminLoginOutcome = { status: "ok" } | { status: "invalid" } | { status: "locked"; retryAfterSeconds: number };

export type AdminLoginDeps = {
  limiter: AdminLoginLimiter;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  env?: Record<string, string | undefined>;
  limits?: AdminLoginLimits;
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Never logs the password, its digest or the client address. */
export async function attemptAdminLogin(
  request: Request,
  password: string,
  expected: string,
  { limiter, now = Date.now, sleep = defaultSleep, env = process.env, limits = ADMIN_LOGIN_LIMITS }: AdminLoginDeps,
): Promise<AdminLoginOutcome> {
  const key = adminClientKey(identifyAdminClient(request, env));
  const before = limiter.check(key, now());
  if (!before.allowed) return { status: "locked", retryAfterSeconds: before.retryAfterSeconds };

  if (adminPasswordMatches(password, expected)) {
    limiter.recordSuccess(key);
    return { status: "ok" };
  }

  const after = limiter.recordFailure(key, now());
  await sleep(limits.failureDelayMs);
  return after.allowed ? { status: "invalid" } : { status: "locked", retryAfterSeconds: after.retryAfterSeconds };
}

export const adminLoginLimiter: AdminLoginLimiter = createMemoryAdminLoginLimiter();
