import {
  createMerchantRegistrationHandlers,
  createMerchantSignInHandlers,
} from "./owner-auth-http";
import { isMerchantPreviewRequest, merchantPreviewOrigin as origin } from "./merchant-preview-connection";

const onboardingPath = "/platform/app/onboarding";
const context = { key: "merchant-registration", defaultPath: onboardingPath, allowedPaths: [onboardingPath] };

// Activation requires session-specific MFA and current provider assurance.
const registration = createMerchantRegistrationHandlers({ origin, context, enabled: false });
const signIn = createMerchantSignInHandlers({
  origin,
  context: { ...context, key: "merchant-returning-sign-in" },
  enabled: false,
});

function previewOnly(handler: (request: Request) => Promise<Response>) {
  return async (request: Request) => {
    if (!isMerchantPreviewRequest(request)) {
      return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    }

    return handler(request);
  };
}

export const merchantRegistrationStart = previewOnly(registration.start);
export const merchantRegistrationCallback = previewOnly(registration.callback);
export const merchantSignInStart = previewOnly(signIn.start);
export const merchantSignInCallback = previewOnly(signIn.callback);
export const merchantSignInStatus = previewOnly(signIn.status);
export const merchantSignInLogout = previewOnly(signIn.logout);
