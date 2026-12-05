// Slows down password guessing on the admin sign-in (group audit, 5 Dec 2026).
//
// The admin area is protected by one shared password and had no limit on wrong tries. This counts wrong tries per
// client address and refuses further tries for a while once the limit is reached. It lives in the server's memory, so
// on Vercel each running instance counts on its own: it slows a guesser down a lot but is not a hard global limit.
// A shared limit (the AWS API or a Vercel firewall rule on /api/admin/session) is the durable fix.

export const MAX_FAILURES = 5;
export const WINDOW_MS = 15 * 60 * 1000;

type Entry = { failures: number; first: number; lockedUntil: number };

export class LoginThrottle {
  private entries = new Map<string, Entry>();

  constructor(
    private readonly maxFailures = MAX_FAILURES,
    private readonly windowMs = WINDOW_MS,
    private readonly now: () => number = Date.now
  ) {}

  /** Milliseconds this address must wait before trying again; 0 when it may try now. */
  retryAfterMs(key: string): number {
    const e = this.entries.get(key);
    if (!e) return 0;
    const t = this.now();
    if (e.lockedUntil > t) return e.lockedUntil - t;
    if (t - e.first > this.windowMs) this.entries.delete(key);
    return 0;
  }

  /** A wrong password from this address. */
  fail(key: string): void {
    const t = this.now();
    let e = this.entries.get(key);
    if (!e || t - e.first > this.windowMs) e = { failures: 0, first: t, lockedUntil: 0 };
    e.failures += 1;
    if (e.failures >= this.maxFailures) e.lockedUntil = t + this.windowMs;
    this.entries.set(key, e);
    if (this.entries.size > 10_000) this.prune(t);
  }

  /** A right password: forget this address's wrong tries. */
  succeed(key: string): void {
    this.entries.delete(key);
  }

  private prune(t: number) {
    for (const [k, e] of this.entries) {
      if (e.lockedUntil <= t && t - e.first > this.windowMs) this.entries.delete(k);
    }
  }
}

/** The caller's address as Vercel reports it (the first x-forwarded-for entry), or "unknown". */
export function clientKey(headers: { get(name: string): string | null }): string {
  const fwd = headers.get("x-forwarded-for") || "";
  const first = fwd.split(",")[0]?.trim();
  return first || headers.get("x-real-ip")?.trim() || "unknown";
}

export const adminLoginThrottle = new LoginThrottle();
