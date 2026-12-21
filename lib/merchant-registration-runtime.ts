import { createRemoteMarketplaceReview, type MarketplaceReviewRequest } from "./marketplace-review-rpc";
import { merchantWorkspaceResume } from "./merchant-workspace-resume";
import { createRemoteStaffSourcing, type StaffSourcingRequest } from "./admin-sourcing-rpc";
import { createRemoteMerchantSourcing, type MerchantSourcingRequest } from "./owner-store-summary-rpc";
import { createRemoteMerchantCheckoutConfirmation, type MerchantCheckoutConfirmationRequest } from "./merchant-test-checkout-confirmation";
import { createMerchantSessionTokenStore, type MerchantSessionTokenRequest } from "./merchant-session-token-store";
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
import { createRemoteSquareStock, createRemoteMerchantTestReturn, createRemoteMerchantSquareOrder, createRemoteMerchantOrders, createRemoteMerchantShipment, createRemoteMerchantSupplierPurchase, type MerchantOrdersRequest, createRemoteMerchantTestCheckout, type MerchantTestCheckoutRequest, createRemoteMerchantKredal, createRemoteMerchantDelivery, createRemoteMerchantContent, type MerchantContentRequest, createRemoteMerchantFirstProduct, createRemoteMerchantStoreSummary, OwnerOperationUnavailable, type MerchantKredalRequest, type MerchantDeliveryRequest, type MerchantProductRequest, type MerchantSummaryRequest, type OwnerStoreSummary } from "./owner-store-summary-rpc";
import type { StoredOwnerSession } from "./owner-sessions";

export type MerchantPrivateRequest = MarketplaceReviewRequest | StaffSourcingRequest | MerchantSourcingRequest | MerchantOrdersRequest | MerchantContentRequest | MerchantRegistrationRequest | MerchantLoginRequest | OwnerAttemptRequest | OwnerLimitRequest | MerchantSessionRequest | MerchantSummaryRequest | MerchantSessionTokenRequest | MerchantProductRequest | MerchantDeliveryRequest | MerchantKredalRequest | MerchantTestCheckoutRequest | MerchantCheckoutConfirmationRequest;
type MerchantRuntimeConfig = Omit<OwnerRuntimeConfig, "binding"> & { useBrandedMerchantLogin?: boolean };

type Dependencies = {
  keys: { attemptEncryption: Uint8Array; registrationProof: Uint8Array; limiterHash: Uint8Array };
  invoke(message: MerchantPrivateRequest): Promise<unknown>;
  identifyConnection(request: Request): Promise<string | null>;
  verifyLoginAssurance: Parameters<typeof createMerchantRegistrationIdentityVerifier>[1];
  retainAccessToken?(sessionToken: string, accessToken: string): Promise<void>;
  verifyCurrentAssurance(session: StoredOwnerSession, sessionToken: string): Promise<{ active: boolean; mfaVerified: boolean }>;
  identityKeys?: JWTVerifyGetKey;
  providerExchange?: typeof fetch;
  reportFailure?(flow: "signup" | "sign_in", stage: string): void;
};

/** Compose signup and registered-merchant session lookup on the web host without a database client. */
export function createPreviewMerchantRegistrationRuntime(
  input: MerchantRuntimeConfig,
  dependencies?: Dependencies,
): ReturnType<typeof createMerchantRegistrationHandlers> & {
  recordSupplierPurchase: ReturnType<typeof createRemoteMerchantSupplierPurchase>;
  updateShipment: ReturnType<typeof createRemoteMerchantShipment>;
  recordSquareOrder: ReturnType<typeof createRemoteMerchantSquareOrder>;
  squareStock: ReturnType<typeof createRemoteSquareStock>;
  updateTestReturn: ReturnType<typeof createRemoteMerchantTestReturn>;
  readOrders: ReturnType<typeof createRemoteMerchantOrders>;
  confirmCheckout: ReturnType<typeof createRemoteMerchantCheckoutConfirmation>;
  checkout: ReturnType<typeof createRemoteMerchantTestCheckout>;
  kredal: ReturnType<typeof createRemoteMerchantKredal>;
  content: ReturnType<typeof createRemoteMerchantContent>;
  delivery: ReturnType<typeof createRemoteMerchantDelivery>;
  firstProduct: ReturnType<typeof createRemoteMerchantFirstProduct>;
  readStore(token: string | undefined): Promise<OwnerStoreSummary>;
  finishReturningSignIn: ReturnType<typeof createRemoteMerchantLoginCompletion>;
  sourcing: ReturnType<typeof createRemoteMerchantSourcing>;
  marketplace: ReturnType<typeof createRemoteMarketplaceReview>;
  staffSourcing: ReturnType<typeof createRemoteStaffSourcing>;
  signIn: ReturnType<typeof createMerchantSignInHandlers>;
} {
  const context = { ...input.context, allowedPaths: [...input.context.allowedPaths] };
  const { origin, useBrandedMerchantLogin } = input;
  const workspacePath = "/platform/app/workspace";
  const signInContext = {
    key: "merchant-returning-sign-in",
    defaultPath: workspacePath,
    allowedPaths: [workspacePath, ...context.allowedPaths],
    allowsAdditionalPath: (destination: string) => merchantWorkspaceResume(destination) !== undefined,
  };
  if (input.mode !== "preview" || input.deployment !== "preview") {
    return {
      ...createMerchantRegistrationHandlers({ origin, context, enabled: false }),
      signIn: createMerchantSignInHandlers({ origin, context: signInContext, enabled: false }),
      async finishReturningSignIn(): Promise<never> {
        throw new OwnerOperationUnavailable();
      },
      async recordSupplierPurchase() { throw new OwnerOperationUnavailable(); },
      async updateShipment() { throw new OwnerOperationUnavailable(); },
      async squareStock() { throw new OwnerOperationUnavailable(); },
      async updateTestReturn() { throw new OwnerOperationUnavailable(); },
      async recordSquareOrder() { throw new OwnerOperationUnavailable(); },
      async readOrders() { throw new OwnerOperationUnavailable(); },
      async confirmCheckout() { throw new OwnerOperationUnavailable(); },
      checkout: {
        async read() { throw new OwnerOperationUnavailable(); },
        async start() { throw new OwnerOperationUnavailable(); },
        async restart() { throw new OwnerOperationUnavailable(); },
        async save() { throw new OwnerOperationUnavailable(); },
      },
      kredal: {
        async read() { throw new OwnerOperationUnavailable(); },
        async save() { throw new OwnerOperationUnavailable(); },
      },
      sourcing: {
        async read() { throw new OwnerOperationUnavailable(); },
        async write() { throw new OwnerOperationUnavailable(); },
      },
      marketplace: {
        async reviews() { throw new OwnerOperationUnavailable(); },
        async decide() { throw new OwnerOperationUnavailable(); },
        async listings() { throw new OwnerOperationUnavailable(); },
      },
      async staffSourcing() { throw new OwnerOperationUnavailable(); },
      content: {
        async read() { throw new OwnerOperationUnavailable(); },
        async save() { throw new OwnerOperationUnavailable(); },
      },
      delivery: {
        async read() { throw new OwnerOperationUnavailable(); },
        async save() { throw new OwnerOperationUnavailable(); },
      },
      firstProduct: {
        async marketplaceRead() { throw new OwnerOperationUnavailable(); },
        async marketplaceWrite() { throw new OwnerOperationUnavailable(); },
        async list() { throw new OwnerOperationUnavailable(); },
        async stockHistory() { throw new OwnerOperationUnavailable(); },
        async stockSchedule() { throw new OwnerOperationUnavailable(); },
        async readHammy() { throw new OwnerOperationUnavailable(); },
        async saveHammy() { throw new OwnerOperationUnavailable(); },
        async add() { throw new OwnerOperationUnavailable(); },
        async describe() { throw new OwnerOperationUnavailable(); },
        async read() { throw new OwnerOperationUnavailable(); },
        async create() { throw new OwnerOperationUnavailable(); },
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

  const { invoke, retainAccessToken, reportFailure } = dependencies;
  const signupFailure = (stage: string) => reportFailure?.("signup", stage);
  const signInFailure = (stage: string) => reportFailure?.("sign_in", stage);
  const attempts = createEncryptedOwnerLoginAttempts(createRemoteOwnerAttemptStore(invoke), attemptEncryption);
  const verify = createMerchantRegistrationIdentityVerifier(input.provider, dependencies.verifyLoginAssurance, dependencies.identityKeys);
  const providerIssuer = "https://cognito-idp.eu-west-2.amazonaws.com/" + input.provider.userPoolId;
  const finishVerifiedRegistration = createRemoteMerchantRegistrationCompletion(
    { deployment: input.deployment, providerIssuer }, registrationProof, { verify, invoke, retainAccessToken, reportCompletionFailure: signupFailure },
  );
  const flowConfig = {
    appOrigin: origin, context, domainPrefix: input.domainPrefix, clientId: input.provider.clientId, useBrandedMerchantLogin,
    scopes: [...new Set(["openid", "email", ...input.provider.requiredScopes, ...(input.additionalScopes ?? [])])],
  };
  const flow = createMerchantRegistrationFlow(flowConfig, { attempts, fetcher: dependencies.providerExchange, reportCallbackFailure: signupFailure, finishVerifiedRegistration });
  const finishReturningSignIn = createRemoteMerchantLoginCompletion({ deployment: input.deployment, providerIssuer }, registrationProof, { verify, invoke, retainAccessToken, reportCompletionFailure: signInFailure });
  const signInFlow = createMerchantSignIn({ ...flowConfig, context: signInContext }, {
    attempts, fetcher: dependencies.providerExchange, reportCallbackFailure: signInFailure, finishVerifiedSignIn: finishReturningSignIn,
  });
  const limit = createOwnerAuthLimiter({
    key: limiterHash, identify: dependencies.identifyConnection, store: createRemoteOwnerLimitStore(invoke),
  });
  const sessions = createRemoteMerchantSessionLifecycle({ deployment: input.deployment, providerIssuer }, invoke);
  const summaryConfig = { deployment: input.deployment, providerIssuer };
  const storeAccess = { loadSession: sessions.load, verifyCurrentAssurance: dependencies.verifyCurrentAssurance, invoke };
  const recordSupplierPurchase = createRemoteMerchantSupplierPurchase(summaryConfig, registrationProof, storeAccess);
  const updateShipment = createRemoteMerchantShipment(summaryConfig, registrationProof, storeAccess);
  const recordSquareOrder = createRemoteMerchantSquareOrder(summaryConfig, registrationProof, storeAccess);
  const squareStock = createRemoteSquareStock(summaryConfig, registrationProof, storeAccess);
  const updateTestReturn = createRemoteMerchantTestReturn(summaryConfig, registrationProof, storeAccess);
  const readOrders = createRemoteMerchantOrders(summaryConfig, registrationProof, storeAccess);
  const readStore = createRemoteMerchantStoreSummary(summaryConfig, registrationProof, storeAccess);
  const checkout = createRemoteMerchantTestCheckout(summaryConfig, registrationProof, storeAccess);
  const kredal = createRemoteMerchantKredal(summaryConfig, registrationProof, storeAccess);
  const content = createRemoteMerchantContent(summaryConfig, registrationProof, storeAccess);
  const delivery = createRemoteMerchantDelivery(summaryConfig, registrationProof, storeAccess);
  const firstProduct = createRemoteMerchantFirstProduct(summaryConfig, registrationProof, storeAccess);
  const sourcing = createRemoteMerchantSourcing(summaryConfig, registrationProof, storeAccess);
  const httpDependencies = {
    limit, sessions,
    async authorise(token: string) { await readStore(token); },
  };
  return {
    ...createMerchantRegistrationHandlers({ origin, context, enabled: true, useBrandedMerchantLogin }, { ...httpDependencies, flow, reportSessionFailure: () => signupFailure("session_lookup") }),
    signIn: createMerchantSignInHandlers({ origin, context: signInContext, enabled: true, useBrandedMerchantLogin }, { ...httpDependencies, flow: signInFlow, reportSessionFailure: () => signInFailure("session_lookup") }),
    readStore,
    recordSquareOrder,
    squareStock,
    updateTestReturn,
    readOrders,
    recordSupplierPurchase,
    updateShipment,
    firstProduct,
    sourcing,
    marketplace: createRemoteMarketplaceReview(registrationProof, invoke),
    staffSourcing: createRemoteStaffSourcing(registrationProof, invoke),
    content,
    delivery,
    kredal,
    checkout,
    confirmCheckout: createRemoteMerchantCheckoutConfirmation(registrationProof, invoke),
    finishReturningSignIn,
  };
}

/** Deployment composition. Verified provider assurance remains mandatory. */
export function createPreviewMerchantRegistrationLambdaRuntime(
  input: MerchantRuntimeConfig,
  lambda: { roleArn: string; functionArn: string },
  dependencies: Omit<Dependencies, "invoke" | "identifyConnection" | "verifyLoginAssurance" | "verifyCurrentAssurance" | "retainAccessToken"> & {
    tokenEncryption: Uint8Array;
  },
) {
  if (input.mode !== "preview" || input.deployment !== "preview") {
    return createPreviewMerchantRegistrationRuntime(input);
  }
  const invoke = createMerchantLambdaTransport({ ...lambda, deployment: input.deployment });
  const tokenEncryption = dependencies.tokenEncryption;
  if (!(tokenEncryption instanceof Uint8Array) || tokenEncryption.byteLength !== 32 ||
      Object.values(dependencies.keys).some(key => key.byteLength === 32 && timingSafeEqual(key, tokenEncryption))) {
    throw new Error("A distinct merchant token encryption key is required.");
  }
  const providerIssuer = "https://cognito-idp.eu-west-2.amazonaws.com/" + input.provider.userPoolId;
  const tokenStore = createMerchantSessionTokenStore({ deployment: input.deployment, providerIssuer }, tokenEncryption, invoke);
  return createPreviewMerchantRegistrationRuntime(input, {
    ...dependencies, invoke,
    retainAccessToken: tokenStore.save, identifyConnection: identifyMerchantPreviewConnection,
    verifyCurrentAssurance: createCognitoCurrentSessionAssurance(input.provider, input.domainPrefix,
      async (_session, sessionToken) => sessionToken ? tokenStore.read(sessionToken) : null,
      { identityKeys: dependencies.identityKeys, useBrandedMerchantLogin: input.useBrandedMerchantLogin }),
    verifyLoginAssurance: createCognitoLoginAssurance(input.domainPrefix, async (_session, _tokens, evidence) => ({
      active: true, // The adapter has just checked the access token against Cognito userInfo.
      mfaVerified: evidence.authenticatorMfa,
    }), undefined, input.useBrandedMerchantLogin),
  });
}
