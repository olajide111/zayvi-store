import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import type { createMerchantRegistrationIdentityVerifier, VerifiedOwnerLogin } from "./owner-identity";
import {
  type createVerifiedMerchantLoginWriter,
  type createVerifiedMerchantRegistrationWriter,
  validateRegistrationStoreName,
} from "./merchant-registration-completion";
import { MerchantAuthenticatorRequired, OwnerLoginError, type OwnerLoginTokens } from "./owner-login";
import { assertVerifiedOwnerLogin } from "./owner-session-completion-rpc";
import type { OwnerSessionRecord } from "./owner-login-completion";

type Config = { deployment: string; providerIssuer: string };
type Operation = "merchant.registration.complete" | "merchant.login.complete";
type MerchantRequest<T extends Operation> = { version: 1; operation: T; proof: string };
export type MerchantRegistrationRequest = MerchantRequest<"merchant.registration.complete">;
export type MerchantLoginRequest = MerchantRequest<"merchant.login.complete">;

const registration = {
  operation: "merchant.registration.complete",
  issuer: "urn:zayvi:preview:merchant-registration-web",
  audience: "urn:zayvi:preview:merchant-registration-db",
  typ: "zayvi-merchant-registration+jwt",
  extraClaims: ["email", "store_name"],
} as const;
const returningLogin = {
  operation: "merchant.login.complete",
  issuer: "urn:zayvi:preview:merchant-login-web",
  audience: "urn:zayvi:preview:merchant-login-db",
  typ: "zayvi-merchant-login+jwt",
  extraClaims: [],
} as const;
type Protocol = typeof registration | typeof returningLogin;
type Verify = ReturnType<typeof createMerchantRegistrationIdentityVerifier>;
type Dependencies<T extends Operation> = {
  verify: Verify;
  /** Private IAM invocation. Do not retry completion automatically. */
  invoke(request: MerchantRequest<T>): Promise<unknown>;
  reportCompletionFailure?(stage: "identity_verification" | "private_completion" | "token_storage"): void;
  retainAccessToken?(sessionToken: string, accessToken: string): Promise<void>;
};
const emailPattern = /^[^\s@]+@[^\s@]+$/;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const exact = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

function settings(config: Config, secret: Uint8Array) {
  if (config.deployment !== "preview" ||
      !/^https:\/\/cognito-idp\.eu-west-2\.amazonaws\.com\/eu-west-2_[A-Za-z0-9]+$/.test(config.providerIssuer) ||
      secret.byteLength !== 32) throw new Error("Preview merchant authentication requires a pinned provider and a dedicated proof key.");
  return { providerIssuer: config.providerIssuer, key: Buffer.from(secret) };
}

export function createRemoteMerchantRegistrationCompletion(config: Config, secret: Uint8Array, dependencies: Dependencies<"merchant.registration.complete">) {
  const finish = createRemoteCompletion(config, secret, registration, dependencies);
  return async (tokens: OwnerLoginTokens, nonce: string, storeName: string) => {
    const name = validateRegistrationStoreName(storeName);
    return finish(tokens, nonce, login => {
      if (login.email.length > 254 || !emailPattern.test(login.email)) throw new OwnerLoginError();
      return { email: login.email, store_name: name };
    });
  };
}

export function createRemoteMerchantLoginCompletion(config: Config, secret: Uint8Array, dependencies: Dependencies<"merchant.login.complete">) {
  const finish = createRemoteCompletion(config, secret, returningLogin, dependencies);
  return (tokens: OwnerLoginTokens, nonce: string) => finish(tokens, nonce, () => ({}));
}

function createRemoteCompletion<T extends Protocol>(
  config: Config, secret: Uint8Array, protocol: T, dependencies: Dependencies<T["operation"]>,
) {
  const { providerIssuer, key } = settings(config, secret);
  const { issuer, audience, typ, operation } = protocol;
  return async (tokens: OwnerLoginTokens, nonce: string, extra: (login: Awaited<ReturnType<Verify>>) => Record<string, string>) => {
    let stage: Parameters<NonNullable<Dependencies<T["operation"]>["reportCompletionFailure"]>>[0] = "identity_verification";
    try {
      const login = await dependencies.verify(tokens, nonce);
      assertVerifiedOwnerLogin(login, providerIssuer);
      stage = "private_completion";
      const sessionToken = randomBytes(32).toString("base64url");
      const sessionHash = createHash("sha256").update(sessionToken).digest("hex");
      const now = Math.floor(Date.now() / 1000);
      const proof = await new SignJWT({
        provider_issuer: providerIssuer,
        auth_time: login.identity.authenticationTime,
        provider_session: login.providerSession.sessionId,
        provider_token: login.providerSession.tokenId,
        session_exp: login.expiresAt,
        ...extra(login),
      }).setProtectedHeader({ alg: "HS256", typ }).setIssuer(issuer).setAudience(audience)
        .setSubject(login.identity.subject).setJti(sessionHash).setIssuedAt(now)
        .setExpirationTime(Math.min(now + 30, login.expiresAt)).sign(key);

      const reply = await dependencies.invoke({ version: 1, operation, proof });
      if (!record(reply) || !exact(reply, ["version", "ok", "expiresAt"]) ||
          reply.version !== 1 || reply.ok !== true || reply.expiresAt !== login.expiresAt) throw new OwnerLoginError();
      stage = "token_storage";
      await dependencies.retainAccessToken?.(sessionToken, tokens.accessToken);
      return { sessionToken };
    } catch (error) {
      dependencies.reportCompletionFailure?.(stage);
      if (operation === registration.operation && stage === "identity_verification" && error instanceof MerchantAuthenticatorRequired) throw error;
      throw new OwnerLoginError();
    }
  };
}

export function createPrivateMerchantRegistrationDispatcher(config: Config, secret: Uint8Array, write: ReturnType<typeof createVerifiedMerchantRegistrationWriter>) {
  return createPrivateCompletion(config, secret, registration, async (login, session, claims) => {
    if (typeof claims.email !== "string" || claims.email.length > 254 || !emailPattern.test(claims.email)) throw new OwnerLoginError();
    await write({ ...login, email: claims.email }, validateRegistrationStoreName(claims.store_name), session);
  });
}

export function createPrivateMerchantLoginDispatcher(config: Config, secret: Uint8Array, write: ReturnType<typeof createVerifiedMerchantLoginWriter>) {
  return createPrivateCompletion(config, secret, returningLogin, write);
}

function createPrivateCompletion(config: Config, secret: Uint8Array, protocol: Protocol,
  write: (login: VerifiedOwnerLogin, session: OwnerSessionRecord, claims: Record<string, unknown>) => Promise<void>) {
  const { providerIssuer, key } = settings(config, secret);
  const { issuer, audience, typ, operation, extraClaims } = protocol;
  const claims = ["iss", "aud", "sub", "iat", "exp", "jti", "provider_issuer", "auth_time",
    "provider_session", "provider_token", "session_exp", ...extraClaims];
  return async (request: unknown) => {
    try {
      if (!record(request) || !exact(request, ["version", "operation", "proof"]) ||
          request.version !== 1 || request.operation !== operation || typeof request.proof !== "string" ||
          request.proof.length > 8192) throw new OwnerLoginError();
      const { payload } = await jwtVerify(request.proof, key, {
        issuer, audience, typ, algorithms: ["HS256"], maxTokenAge: 30, requiredClaims: claims,
      });
      const now = Math.floor(Date.now() / 1000);
      if (!exact(payload, claims) || payload.aud !== audience || payload.provider_issuer !== providerIssuer ||
          typeof payload.sub !== "string" || typeof payload.jti !== "string" || !/^[a-f0-9]{64}$/.test(payload.jti) ||
          typeof payload.iat !== "number" || !Number.isSafeInteger(payload.iat) || payload.iat > now ||
          typeof payload.exp !== "number" || !Number.isSafeInteger(payload.exp) ||
          payload.exp <= payload.iat || payload.exp - payload.iat > 30 ||
          typeof payload.auth_time !== "number" || typeof payload.session_exp !== "number" || payload.exp > payload.session_exp ||
          typeof payload.provider_session !== "string" || typeof payload.provider_token !== "string") throw new OwnerLoginError();

      const identity = { issuer: providerIssuer, subject: payload.sub, authenticationTime: payload.auth_time, mfaVerified: true as const };
      const login: VerifiedOwnerLogin = {
        identity,
        providerSession: { ...identity, sessionId: payload.provider_session, tokenId: payload.provider_token },
        expiresAt: payload.session_exp,
      };
      assertVerifiedOwnerLogin(login, providerIssuer);
      await write(login, {
        sessionHash: payload.jti,
        providerSessionId: login.providerSession.sessionId,
        providerTokenId: login.providerSession.tokenId,
        expiresAt: login.expiresAt,
      }, payload);
      return { version: 1, ok: true, expiresAt: login.expiresAt };
    } catch {
      throw new OwnerLoginError();
    }
  };
}
