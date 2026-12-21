import { createPreviewMerchantRegistrationLambdaRuntime } from "./merchant-registration-runtime";
import { cognitoHostedOrigin } from "./owner-login";
import { merchantPreviewOrigin } from "./merchant-preview-connection";

const merchantDomainPrefix = "zayvi-preview-merchants-001961766018";
const merchantClientId = "1ftq5s1goblb1aj2k4cablonu5";

export const merchantPreviewLambda = {
  roleArn: "arn:aws:iam::001961766018:role/zayvi-preview-merchant-registration-vercel",
  functionArn: "arn:aws:lambda:eu-west-2:001961766018:function:zayvi-preview-merchant-registration:live",
};

export function merchantPreviewLogoutUrl() {
  const url = new URL("/logout", cognitoHostedOrigin(merchantDomainPrefix, process.env.ZAYVI_MERCHANT_BRANDED_LOGIN === "true"));
  url.searchParams.set("client_id", merchantClientId);
  url.searchParams.set("logout_uri", merchantPreviewOrigin + "/platform/app");
  return url.toString();
}

export const merchantOnboardingPath = "/platform/app/onboarding";
export const merchantRegistrationContext = {
  key: "merchant-registration",
  defaultPath: merchantOnboardingPath,
  allowedPaths: [merchantOnboardingPath],
};

function readKey(value: string | undefined) {
  return value && /^[0-9a-f]{64}$/i.test(value) ? Buffer.from(value, "hex") : null;
}

let runtime: ReturnType<typeof createPreviewMerchantRegistrationLambdaRuntime> | undefined;

export function getMerchantPreviewRuntime(env: Record<string, string | undefined> = process.env) {
  if (env.VERCEL !== "1" || env.VERCEL_ENV !== "preview" || env.ZAYVI_MERCHANT_PREVIEW_ENABLED !== "true") {
    return undefined;
  }
  const attemptEncryption = readKey(env.ZAYVI_MERCHANT_ATTEMPT_KEY);
  const registrationProof = readKey(env.ZAYVI_MERCHANT_PROOF_KEY);
  const limiterHash = readKey(env.ZAYVI_MERCHANT_LIMITER_KEY);
  const tokenEncryption = readKey(env.ZAYVI_MERCHANT_TOKEN_KEY);
  if (!attemptEncryption || !registrationProof || !limiterHash || !tokenEncryption) return undefined;
  if (env === process.env && runtime) return runtime;

  try {
    const configured = createPreviewMerchantRegistrationLambdaRuntime({
      mode: "preview",
      deployment: "preview",
      origin: merchantPreviewOrigin,
      context: merchantRegistrationContext,
      domainPrefix: merchantDomainPrefix,
      useBrandedMerchantLogin: env.ZAYVI_MERCHANT_BRANDED_LOGIN === "true",
      provider: {
        userPoolId: "eu-west-2_74NzlOPt6",
        clientId: merchantClientId,
        requiredScopes: ["zayvi/store.access"],
      },
    }, merchantPreviewLambda, {
      keys: { attemptEncryption, registrationProof, limiterHash },
      tokenEncryption,
      reportFailure(flow, stage) {
        console.warn(JSON.stringify({ event: "merchant_auth_callback_failed", flow, stage }));
      },
    });
    if (env === process.env) runtime = configured;
    return configured;
  } catch {
    return undefined;
  }
}
