let signedIn = false;

export function setOnboardingSignedIn(value: boolean) {
  signedIn = value;
}

export async function getMerchantPreviewSession() {
  return signedIn ? {
    token: "existing-merchant-test-session",
    runtime: { readStore: async () => ({ name: "Existing merchant", status: "draft" }) },
  } : null;
}
