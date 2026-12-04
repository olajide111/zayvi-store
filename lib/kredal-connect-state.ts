import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const kredalConnectReturnPath = "/admin/payments/kredal/return";
export const kredalConnectionStatuses = ["pending", "active", "revoked", "declined", "expired"] as const;
export type KredalConnectionStatus = typeof kredalConnectionStatuses[number];

export function isKredalConnectionStatus(value: unknown): value is KredalConnectionStatus {
  return kredalConnectionStatuses.some(status => status === value);
}

export function kredalConnectReturnUrl() {
  const origin = new URL(process.env.KREDAL_CONNECT_RETURN_ORIGIN ?? "https://preview.zayvi.store");
  if (origin.protocol !== "https:" || origin.href !== origin.origin + "/") {
    throw new Error("Kredal return origin must be a configured HTTPS origin.");
  }
  return new URL(kredalConnectReturnPath, origin).href;
}

export function newKredalConnectState() {
  return randomBytes(24).toString("base64url");
}

export function kredalConnectStateHash(state: unknown, session: string, storeId: string, connectionId: string) {
  if (typeof state !== "string" || !/^[!-~]{1,200}$/.test(state)) return null;
  return createHmac("sha256", session).update(JSON.stringify(["kredal-connect", storeId, connectionId, state])).digest("hex");
}

export function matchesKredalConnectState(expected: unknown, actual: string | null) {
  return typeof expected === "string" && /^[0-9a-f]{64}$/.test(expected) && actual !== null &&
    /^[0-9a-f]{64}$/.test(actual) && timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(actual, "hex"));
}
