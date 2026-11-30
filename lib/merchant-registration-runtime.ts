import { timingSafeEqual } from "node:crypto";
import type { JWTVerifyGetKey } from "jose";
import { createRemoteMerchantLoginCompletion, createRemoteMerchantRegistrationCompletion, type MerchantRegistrationRequest, type MerchantLoginRequest } from "./merchant-registration-rpc";
import { createMerchantRegistrationHandlers, createMerchantSignInHandlers } from "./owner-auth-http";
import type { OwnerRuntimeConfig } from "./owner-auth-runtime";
import { createMerchantRegistrationIdentityVerifier } from "./owner-identity";
import { createEncryptedOwnerLoginAttempts } from "./owner-login-attempts";
import { createRemoteOwnerAttemptStore, type OwnerAttemptRequest } from "./owner-attempt-rpc";
import { createMerchantRegistrationFlow, createMerchantSignIn } from "./owner-login";
import { createOwnerAuthLimiter } from "./owner-rate-limit";
import { createRemoteOwnerLimitStore, type OwnerLimitRequest } from "./owner-rate-limit-rpc";
import { createRemoteMerchantSessionLifecycle, type MerchantSessionRequest } from "./merchant-session-lifecycle-rpc";
import { createMerchantLambdaTransport } from "./merchant-lambda-transport";
import { identifyMerchantPreviewConnection } from "./merchant-preview-connection";
import { createCognitoCurrentSessionAssurance, createCognitoLoginAssurance } from "./cognito-login-assurance";
import { createRemoteMerchantStoreSummary, OwnerOperationUnavailable, type MerchantSummaryRequest, type OwnerStoreSummary } from "./owner-store-summary-rpc";
import type { StoredOwnerSession } from "./owner-sessions";

export type MerchantPrivateRequest = MerchantRegistrationRequest | MerchantLoginRequest | OwnerAttemptRequest | OwnerLimitRequest | MerchantSessionRequest | MerchantSummaryRequest;
type Dependencies = {
  keys: { attemptEncryption: Uint8Array; registrationProof: Uint8Array; limiterHash: Uint8Array };
  invoke(message: MerchantPrivateRequest): Promise<unknown>;
  identifyConnection(request: Request): Promise<string | null>;
  verifyLoginAssurance: Parameters<typeof createMerchantRegistrationIdentityVerifier>[1];
  verifyCurrentAssurance(session: StoredOwnerSession): Promise<{ active: boolean; mfaVerified: boolean }>;
  identityKeys?: JWTVerifyGetKey;
  providerExchange?: typeof fetch;
};

/** Compose signup and registered-merchant session lookup on the web host without a database client. */
export function createPreviewMerchantRegistrationRuntime(
  input: Omit<OwnerRuntimeConfig, "binding">,
  dependencies?: Dependencies,
): ReturnType<typeof createMerchantRegistrationHandlers> & {
  readStore(token: string | undefined): Promise<OwnerStoreSummary>;
  finishReturningSignIn: ReturnType<typeof createRemoteMerchantLoginCompletion>;
  signIn: ReturnType<typeof createMerchantSignInHandlers>;
} {
  const context = { ...input.context, allowedPaths: [...input.context.allowedPaths] };
  const { origin } = input;
  const signInContext = { ...context, key: "merchant-returning-sign-in" };
  if (input.mode !== "preview" || input.deployment !== "preview") {
    return {
      ...createMerchantRegistrationHandlers({ origin, context, enabled: false }),
      signIn: createMerchantSignInHandlers({ origin, context: signInContext, enabled: false }),
      async finishReturningSignIn(): Promise<never> {
        throw new OwnerOperationUnavailable();
      },
      async readStore(): Promise<never> {
        throw new OwnerOperationUnavailable();
      },
    };
  }
  if (!dependencies || typeof dependencies.invoke !== "function" ||
      typeof dependencies.identifyConnection !== "function" || typeof dependencies.verifyCurrentAssurance !== "function") {
    throw new Error("Complete Preview merchant registration adapters are required.");
  }
  const { attemptEncryption, registrationProof, limiterHash } = dependencies.keys;
  const values = [attemptEncryption, registrationProof, limiterHash];
  if (values.some(value => !(value instanceof Uint8Array) || value.byteLength !== 32)) {
    throw new Error("Three dedicated merchant registration keys are required.");
  }
  if (timingSafeEqual(attemptEncryption, registrationProof) || timingSafeEqual(attemptEncryption, limiterHash) ||
      timingSafeEqual(registrationProof, limiterHash)) throw new Error("Merchant registration runtime keys must be distinct.");

  const { invoke } = dependencies;
  const attempts = createEncryptedOwnerLoginAttempts(createRemoteOwnerAttemptStore(invoke), attemptEncryption);
  const verify = createMerchantRegistrationIdentityVerifier(input.provider, dependencies.verifyLoginAssurance, dependencies.identityKeys);
  const providerIssuer = "https://cognito-idp.eu-west-2.amazonaws.com/" + input.provider.userPoolId;
  const finishVerifiedRegistration = createRemoteMerchantRegistrationCompletion(
    { deployment: input.deployment, providerIssuer }, registrationProof, { verify, invoke },
  );
  const flowConfig = {
    appOrigin: origin, context, domainPrefix: input.domainPrefix, clientId: input.provider.clientId,
    scopes: [...new Set(["openid", "email", ...input.provider.requiredScopes, ...(input.additionalScopes ?? [])])],
  };
  const flow = createMerchantRegistrationFlow(flowConfig, { attempts, fetcher: dependencies.providerExchange, finishVerifiedRegistration });
  const finishReturningSignIn = createRemoteMerchantLoginCompletion({ deployment: input.deployment, providerIssuer }, registrationProof, { verify, invoke });
  const signInFlow = createMerchantSignIn({ ...flowConfig, context: signInContext }, {
    attempts, fetcher: dependencies.providerExchange, finishVerifiedSignIn: finishReturningSignIn,
  });
  const limit = createOwnerAuthLimiter({
    key: limiterHash, identify: dependencies.identifyConnection, store: createRemoteOwnerLimitStore(invoke),
  });
  const sessions = createRemoteMerchantSessionLifecycle({ deployment: input.deployment, providerIssuer }, invoke);
  const readStore = createRemoteMerchantStoreSummary({ deployment: input.deployment, providerIssuer }, registrationProof, {
    loadSession: sessions.load, verifyCurrentAssurance: dependencies.verifyCurrentAssurance, invoke,
  });
  const httpDependencies = {
    limit, sessions,
    async authorise(token: string) { await readStore(token); },
  };
  return {
    ...createMerchantRegistrationHandlers({ origin, context, enabled: true }, { ...httpDependencies, flow }),
    signIn: createMerchantSignInHandlers({ origin, context: signInContext, enabled: true }, { ...httpDependencies, flow: signInFlow }),
    readStore,
    finishReturningSignIn,
  };
}

/** Deployment composition. Verified provider assurance remains mandatory. */
export function createPreviewMerchantRegistrationLambdaRuntime(
  input: Omit<OwnerRuntimeConfig, "binding">,
  lambda: { roleArn: string; functionArn: string },
  dependencies: Omit<Dependencies, "invoke" | "identifyConnection" | "verifyLoginAssurance" | "verifyCurrentAssurance"> & {
    loadAccessToken: Parameters<typeof createCognitoCurrentSessionAssurance>[2];
  },
) {
  if (input.mode !== "preview" || input.deployment !== "preview") {
    return createPreviewMerchantRegistrationRuntime(input);
  }
  const invoke = createMerchantLambdaTransport({ ...lambda, deployment: input.deployment });
  return createPreviewMerchantRegistrationRuntime(input, {
    ...dependencies, invoke, identifyConnection: identifyMerchantPreviewConnection,
    verifyCurrentAssurance: createCognitoCurrentSessionAssurance(input.provider, input.domainPrefix,
      dependencies.loadAccessToken, { identityKeys: dependencies.identityKeys }),
    verifyLoginAssurance: createCognitoLoginAssurance(input.domainPrefix, async (_session, _tokens, evidence) => ({
      active: true, // The adapter has just checked the access token against Cognito userInfo.
      mfaVerified: evidence.authenticatorMfa,
    })),
  });
}
