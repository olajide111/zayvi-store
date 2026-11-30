import type { JWTVerifyGetKey } from "jose";
import { createOwnerTokenVerifier, type OwnerIdentityConfig, type createMerchantRegistrationIdentityVerifier } from "./owner-identity";
import type { StoredOwnerSession } from "./owner-sessions";
import { cognitoHostedOrigin } from "./owner-login";

type VerifyLoginAssurance = Parameters<typeof createMerchantRegistrationIdentityVerifier>[1];
const denied = { active: false, mfaVerified: false } as const;

async function readUserInfo(response: Response): Promise<{ sub?: unknown } | null> {
  const reader = response.body?.getReader();
  if (!reader) return null;

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(body + decoder.decode());
      size += value.byteLength;
      if (size > 16_384) {
        void reader.cancel().catch(() => {});
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

/** Use after signed-token validation. Cognito userInfo checks liveness; session MFA remains independently verified. */
export function createCognitoLoginAssurance(
  domainPrefix: string,
  verifyMfaAssurance: VerifyLoginAssurance,
  fetcher: typeof fetch = fetch,
  useBrandedMerchantLogin = false,
): VerifyLoginAssurance {
  if (typeof verifyMfaAssurance !== "function") throw new Error("Verified Cognito MFA assurance is required.");
  const endpoint = cognitoHostedOrigin(domainPrefix, useBrandedMerchantLogin) + "/oauth2/userInfo";

  return async (session, tokens, evidence) => {
    try {
      if (!await hasActiveSubject(endpoint, tokens.accessToken, session.subject, fetcher)) return denied;
      const assurance = await verifyMfaAssurance(session, tokens, evidence);
      return { active: assurance.active === true, mfaVerified: assurance.mfaVerified === true };
    } catch {
      return denied;
    }
  };
}

async function hasActiveSubject(endpoint: string, accessToken: string, subject: string, fetcher: typeof fetch) {
  const response = await fetcher(endpoint, {
    method: "GET",
    headers: { Authorization: "Bearer " + accessToken, Accept: "application/json" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (response.status !== 200) {
    void response.body?.cancel().catch(() => {});
    return false;
  }

  const user = await readUserInfo(response);
  return user?.sub === subject;
}

/** Recheck the exact access token from a previously verified login, using server-side token storage. */
export function createCognitoCurrentSessionAssurance(
  provider: OwnerIdentityConfig,
  domainPrefix: string,
  loadAccessToken: (session: StoredOwnerSession, sessionToken?: string) => Promise<string | null>,
  { identityKeys, fetcher = fetch, useBrandedMerchantLogin }: { identityKeys?: JWTVerifyGetKey; fetcher?: typeof fetch; useBrandedMerchantLogin?: boolean } = {},
) {
  if (typeof loadAccessToken !== "function") throw new Error("Merchant access token storage is required.");
  const endpoint = cognitoHostedOrigin(domainPrefix, useBrandedMerchantLogin) + "/oauth2/userInfo";
  const { verifyAccessTokenSession } = createOwnerTokenVerifier(provider, identityKeys);

  return async (stored: StoredOwnerSession, sessionToken?: string) => {
    try {
      // Snapshot the binding before awaiting a storage read.
      const expected = { ...stored };
      const now = () => Math.floor(Date.now() / 1000);
      if (!Number.isSafeInteger(expected.expiresAt) || expected.expiresAt <= now()) return denied;
      const token = await loadAccessToken({ ...expected }, sessionToken);
      if (!token) return denied;
      const { session, authenticatorMfa, expiresAt } = await verifyAccessTokenSession(token);

      if (!authenticatorMfa || session.issuer !== expected.issuer || session.subject !== expected.subject ||
          session.tokenId !== expected.providerTokenId || session.sessionId !== expected.providerSessionId ||
          session.authenticationTime !== expected.authenticationTime || expiresAt < expected.expiresAt) return denied;

      if (!await hasActiveSubject(endpoint, token, expected.subject, fetcher) || expected.expiresAt <= now()) return denied;
      return { active: true, mfaVerified: true };
    } catch {
      return denied;
    }
  };
}
