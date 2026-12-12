import { merchantWorkspaceResume } from "./merchant-workspace-resume";
import {
  createMerchantRegistrationHandlers,
  createMerchantSignInHandlers,
} from "./owner-auth-http";
import { isMerchantPreviewRequest, merchantPreviewOrigin as origin } from "./merchant-preview-connection";

import {
  getMerchantPreviewRuntime,
  merchantPreviewLogoutUrl,
  merchantOnboardingPath as onboardingPath,
  merchantRegistrationContext as context,
} from "./merchant-preview-runtime-config";

// Activation requires session-specific MFA and current provider assurance.
const registration = createMerchantRegistrationHandlers({ origin, context, enabled: false });
const signIn = createMerchantSignInHandlers({
  origin,
  context: { ...context, key: "merchant-returning-sign-in", allowsAdditionalPath: destination => merchantWorkspaceResume(destination) !== undefined },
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

function withBrowserRecovery(handler: (request: Request) => Promise<Response>) {
  return previewOnly(async (request) => {
    const response = await handler(request);
    if (response.status !== 503 || request.headers.get("sec-fetch-mode") !== "navigate") {
      return response;
    }

    const headers = new Headers(response.headers);
    headers.delete("content-type");
    headers.set("Location", origin + onboardingPath + "?error=merchant_unavailable");
    return new Response(null, { status: 303, headers });
  });
}

export const merchantRegistrationStart = previewOnly(request => (getMerchantPreviewRuntime()?.start ?? registration.start)(request));
export const merchantRegistrationCallback = withBrowserRecovery(request => (getMerchantPreviewRuntime()?.callback ?? registration.callback)(request));
export const merchantSignInStart = withBrowserRecovery(request => (getMerchantPreviewRuntime()?.signIn.start ?? signIn.start)(request));
export const merchantSignInCallback = withBrowserRecovery(request => (getMerchantPreviewRuntime()?.signIn.callback ?? signIn.callback)(request));
export const merchantSignInStatus = previewOnly(request => (getMerchantPreviewRuntime()?.signIn.status ?? signIn.status)(request));
export const merchantSignInLogout = previewOnly(async request => {
  const response = await (getMerchantPreviewRuntime()?.signIn.logout ?? signIn.logout)(request);
  if (response.status !== 204 || request.headers.get("sec-fetch-mode") !== "navigate") return response;
  const headers = new Headers(response.headers);
  headers.set("Location", merchantPreviewLogoutUrl());
  return new Response(null, { status: 303, headers });
});
