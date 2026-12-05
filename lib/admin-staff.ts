import { createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_STAFF_COOKIE = "__Host-zayvi_admin_staff";
export const ADMIN_STAFF_ATTEMPT_COOKIE = "__Host-zayvi_admin_attempt";
export const ADMIN_STAFF_CALLBACK = "/api/admin/staff/callback";
export const ADMIN_STAFF_ATTEMPT_AGE = 10 * 60;
export const ADMIN_STAFF_SESSION_AGE = 30 * 60;

export const staffRoles = {
  owner: "Owner",
  viewer: "Read-only",
  operations: "Operations",
  sourcing: "Sourcing",
  finance: "Finance",
} as const;

type StaffRole = keyof typeof staffRoles;
type StaffAccount = { name: string; role: StaffRole };
export type AdminStaff = StaffAccount & { subject: string };
type StaffConfig = {
  origin: string;
  domainPrefix: string;
  poolId: string;
  clientId: string;
  secret: Buffer;
  accounts: Map<string, StaffAccount>;
};
type CookieReader = { getAll(name: string): { value: string }[] };
const tokenPattern = /^[a-zA-Z0-9_-]{43}$/;
const subjectPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function readAdminStaffConfig(env: Readonly<Record<string, string | undefined>> = process.env): StaffConfig | null {
  if (env.ZAYVI_ADMIN_STAFF_ENABLED !== "true") return null;
  const {
    ZAYVI_ADMIN_STAFF_ORIGIN: origin,
    ZAYVI_ADMIN_STAFF_DOMAIN: domainPrefix,
    ZAYVI_ADMIN_STAFF_POOL_ID: poolId,
    ZAYVI_ADMIN_STAFF_CLIENT_ID: clientId,
    ZAYVI_ADMIN_STAFF_SESSION_KEY: signingKey,
    ZAYVI_ADMIN_STAFF_ACCOUNTS: rawAccounts,
  } = env;

  try {
    if (!origin || new URL(origin).origin !== origin || !origin.startsWith("https://") ||
      !domainPrefix || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domainPrefix) ||
      !poolId || !/^eu-west-2_[A-Za-z0-9]+$/.test(poolId) ||
      !clientId || !/^[a-z0-9]{1,128}$/.test(clientId) ||
      !signingKey || !tokenPattern.test(signingKey) || !rawAccounts || rawAccounts.length > 32_768) return null;

    const input: unknown = JSON.parse(rawAccounts);
    if (!input || typeof input !== "object" || Array.isArray(input)) return null;
    const accounts = new Map<string, StaffAccount>();
    for (const [subject, account] of Object.entries(input)) {
      if (!subjectPattern.test(subject) || !account || typeof account !== "object" ||
        typeof account.role !== "string" || !Object.hasOwn(staffRoles, account.role) ||
        typeof account.name !== "string" || !account.name.trim() || account.name.length > 80 || /\p{Cc}/u.test(account.name)) return null;
      const key = subject.toLowerCase();
      if (accounts.has(key)) return null;
      accounts.set(key, { name: account.name.trim(), role: account.role as StaffRole });
    }
    if (accounts.size === 0 || accounts.size > 100) return null;
    return { origin, domainPrefix, poolId, clientId, secret: Buffer.from(signingKey, "base64url"), accounts };
  } catch {
    return null;
  }
}

type Purpose = "attempt" | "session";
type SignedPayload = { iat: number; exp: number };

function signature(config: StaffConfig, purpose: Purpose, value: string) {
  return createHmac("sha256", config.secret)
    .update(JSON.stringify(["zayvi-admin-staff-v1", purpose, config.origin, config.domainPrefix, config.poolId, config.clientId, value]))
    .digest();
}

function encode(config: StaffConfig, purpose: Purpose, claims: object, ttl: number, now: number) {
  const payload = Buffer.from(JSON.stringify({ ...claims, iat: now, exp: now + ttl })).toString("base64url");
  return `${payload}.${signature(config, purpose, payload).toString("base64url")}`;
}

function decode(config: StaffConfig, purpose: Purpose, raw: string | undefined, maxAge: number, now: number) {
  const [payload, mac, extra] = (raw ?? "").split(".");
  if (!/^[A-Za-z0-9_-]{1,1024}$/.test(payload) || !tokenPattern.test(mac ?? "") || extra !== undefined) return null;
  if (!timingSafeEqual(signature(config, purpose, payload), Buffer.from(mac, "base64url"))) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as SignedPayload & Record<string, unknown>;
    if (!claims || !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) ||
      claims.iat > now || claims.exp <= now || claims.exp - claims.iat > maxAge) return null;
    return claims;
  } catch {
    return null;
  }
}

export function adminCookieValue(cookies: CookieReader, name: string) {
  const values = cookies.getAll(name);
  return values.length === 1 ? values[0].value : undefined;
}

type StaffAttempt = { state: string; nonce: string; verifier: string };

export function createAdminStaffAttempt(config: StaffConfig, attempt: StaffAttempt, now = epoch()) {
  return encode(config, "attempt", attempt, ADMIN_STAFF_ATTEMPT_AGE, now);
}

export function readAdminStaffAttempt(config: StaffConfig, cookie: string | undefined, now = epoch()): StaffAttempt | null {
  const claims = decode(config, "attempt", cookie, ADMIN_STAFF_ATTEMPT_AGE, now);
  if (!claims) return null;
  const { state, nonce, verifier } = claims;
  if (typeof state !== "string" || !tokenPattern.test(state) || typeof nonce !== "string" || !tokenPattern.test(nonce) ||
    typeof verifier !== "string" || !tokenPattern.test(verifier)) return null;
  return { state, nonce, verifier };
}

export function createAdminStaffSession(config: StaffConfig, subject: string, providerExpiry: number, now = epoch()) {
  const ttl = Math.min(providerExpiry - now, ADMIN_STAFF_SESSION_AGE);
  if (!config.accounts.has(subject.toLowerCase()) || !Number.isSafeInteger(ttl) || ttl <= 0) return null;
  return { cookie: encode(config, "session", { sub: subject.toLowerCase() }, ttl, now), ttl };
}

export function readAdminStaffSession(cookies: CookieReader, config = readAdminStaffConfig(), now = epoch()): AdminStaff | null {
  if (!config) return null;
  const claims = decode(config, "session", adminCookieValue(cookies, ADMIN_STAFF_COOKIE), ADMIN_STAFF_SESSION_AGE, now);
  if (typeof claims?.sub !== "string") return null;
  const account = config.accounts.get(claims.sub);
  return account ? { ...account, subject: claims.sub } : null;
}

function epoch() {
  return Math.floor(Date.now() / 1000);
}

type StaffTask = { id: string; title: string; type: string; market: "GB" | "NG" | null };
const allTaskTypes = ["purchase_order", "return", "product_discovery", "supplier_review"];
const allowedTasks: Record<StaffRole, readonly string[]> = {
  owner: allTaskTypes, viewer: allTaskTypes, operations: ["purchase_order", "return"],
  sourcing: ["product_discovery", "supplier_review"], finance: ["return"],
};

export function adminStaffTasks(role: StaffRole, data: unknown): StaffTask[] | null {
  if (!data || typeof data !== "object" || !("items" in data) || !Array.isArray(data.items)) return null;
  return data.items.flatMap((item): StaffTask[] => {
    if (!item || typeof item.id !== "string" || typeof item.title !== "string" || !allowedTasks[role].includes(item.type)) return [];
    if (role === "finance" && item.metadata?.refundStatus !== "pending_provider") return [];
    return [{ id: item.id, title: item.title, type: item.type, market: item.marketCode === "GB" || item.marketCode === "NG" ? item.marketCode : null }];
  }).slice(0, 50);
}

export function canReviewSellerSourcing(role: unknown) {
  return role === "owner" || role === "sourcing";
}

export function canReviewStaffTask(role: unknown, taskKey: string) {
  const match = /^(po|return|supplier|discovery):[a-f0-9-]{36}$/.exec(taskKey);
  if (!match || role === "viewer") return false;
  if (role === "owner") return true;
  if (role === "operations") return match[1] === "po" || match[1] === "return";
  if (role === "finance") return match[1] === "return";
  return role === "sourcing" && (match[1] === "supplier" || match[1] === "discovery");
}
