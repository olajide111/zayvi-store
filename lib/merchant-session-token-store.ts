import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { OwnerSessionUnavailable } from "./owner-session-lifecycle-rpc";
import type { StoreDatabaseClient } from "./store-database";

type Config = { deployment: string; providerIssuer: string };
export type MerchantSessionTokenRequest =
  | { version: 1; operation: "merchant.token.save"; sessionHash: string; ciphertext: string }
  | { version: 1; operation: "merchant.token.read"; sessionHash: string };

const ciphertextPattern = /^1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]+$/;
const validCiphertext = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 22000 && ciphertextPattern.test(value);

function previewIssuer(config: Config) {
  if (config.deployment !== "preview" || !/^https:\/\/cognito-idp\.eu-west-2\.amazonaws\.com\/eu-west-2_[A-Za-z0-9]+$/.test(config.providerIssuer)) {
    throw new OwnerSessionUnavailable();
  }
  return config.providerIssuer;
}

export function createMerchantSessionTokenStore(
  config: Config,
  encryptionKey: Uint8Array,
  invoke: (request: MerchantSessionTokenRequest) => Promise<unknown>,
) {
  const issuer = previewIssuer(config);
  if (encryptionKey.byteLength !== 32) throw new OwnerSessionUnavailable();
  const key = Buffer.from(encryptionKey);
  const hash = (handle: string) => {
    if (!/^[A-Za-z0-9_-]{43}$/.test(handle)) throw new OwnerSessionUnavailable();
    return createHash("sha256").update(handle).digest("hex");
  };
  const binding = (sessionHash: string) => Buffer.from(`zayvi-merchant-token:v1:${issuer}:${sessionHash}`);

  return {
    async save(handle: string, accessToken: string) {
      try {
        if (!accessToken || Buffer.byteLength(accessToken, "utf8") > 16384) throw new OwnerSessionUnavailable();
        const sessionHash = hash(handle);
        const iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", key, iv);
        cipher.setAAD(binding(sessionHash));
        const encrypted = Buffer.concat([cipher.update(accessToken, "utf8"), cipher.final()]);
        const ciphertext = ["1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
        const result = await invoke({ version: 1, operation: "merchant.token.save", sessionHash, ciphertext });
        if (!result || typeof result !== "object" || !("ok" in result) || result.ok !== true) throw new OwnerSessionUnavailable();
      } catch {
        throw new OwnerSessionUnavailable();
      }
    },
    async read(handle: string) {
      try {
        const sessionHash = hash(handle);
        const result = await invoke({ version: 1, operation: "merchant.token.read", sessionHash });
        if (!result || typeof result !== "object" || !("ciphertext" in result)) throw new OwnerSessionUnavailable();
        if (result.ciphertext === null) return null;
        if (!validCiphertext(result.ciphertext)) throw new OwnerSessionUnavailable();
        const [, iv, tag, encrypted] = result.ciphertext.split(".");
        const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
        decipher.setAAD(binding(sessionHash));
        decipher.setAuthTag(Buffer.from(tag, "base64url"));
        return Buffer.concat([decipher.update(Buffer.from(encrypted, "base64url")), decipher.final()]).toString("utf8");
      } catch {
        throw new OwnerSessionUnavailable();
      }
    },
  };
}

export function createMerchantSessionTokenDispatcher(config: Config, lookup: Pick<StoreDatabaseClient, "query">) {
  const issuer = previewIssuer(config);
  return async (request: unknown) => {
    try {
      if (!request || typeof request !== "object") throw new OwnerSessionUnavailable();
      const value = request as Record<string, unknown>;
      if (value.version !== 1 || typeof value.sessionHash !== "string" || !/^[0-9a-f]{64}$/.test(value.sessionHash)) {
        throw new OwnerSessionUnavailable();
      }
      if (value.operation === "merchant.token.save" && Object.keys(value).length === 4 && validCiphertext(value.ciphertext)) {
        const { rows } = await lookup.query("SELECT zayvi_registration.save_session_ciphertext($1,$2,$3) AS saved",
          [value.sessionHash, issuer, value.ciphertext]);
        if (rows.length === 1 && rows[0].saved === true) return { ok: true };
      }
      if (value.operation === "merchant.token.read" && Object.keys(value).length === 3) {
        const { rows } = await lookup.query("SELECT zayvi_registration.read_session_ciphertext($1,$2) AS ciphertext",
          [value.sessionHash, issuer]);
        const ciphertext = rows[0]?.ciphertext;
        if (rows.length === 1 && (ciphertext === null || validCiphertext(ciphertext))) return { ciphertext };
      }
      throw new OwnerSessionUnavailable();
    } catch {
      throw new OwnerSessionUnavailable();
    }
  };
}
