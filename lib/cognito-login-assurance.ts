import type { createMerchantRegistrationIdentityVerifier } from "./owner-identity";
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
): VerifyLoginAssurance {
  if (typeof verifyMfaAssurance !== "function") throw new Error("Verified Cognito MFA assurance is required.");
  const endpoint = cognitoHostedOrigin(domainPrefix) + "/oauth2/userInfo";

  return async (session, tokens, evidence) => {
    try {
      const response = await fetcher(endpoint, {
        method: "GET",
        headers: { Authorization: "Bearer " + tokens.accessToken, Accept: "application/json" },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (response.status !== 200) {
        void response.body?.cancel().catch(() => {});
        return denied;
      }

      const user = await readUserInfo(response);
      if (user?.sub !== session.subject) return denied;
      const assurance = await verifyMfaAssurance(session, tokens, evidence);
      return { active: assurance.active === true, mfaVerified: assurance.mfaVerified === true };
    } catch {
      return denied;
    }
  };
}
