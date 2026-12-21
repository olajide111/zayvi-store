import { redirect } from "next/navigation";
import { merchantWorkspaceResume } from "@/lib/merchant-workspace-resume";
import type { Metadata } from "next";
import { getMerchantPreviewSession } from "../merchant-session";
import MerchantOnboardingView from "./MerchantOnboardingView";

export const metadata: Metadata = {
  title: "Merchant accounts | Zayvi",
  description: "Sign in, create a merchant account or prepare a store brief for Zayvi.",
};

export default async function MerchantOnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; resume?: string | string[]; view?: string | string[]; intent?: string | string[] }>;
}) {
  const { error, resume, view, intent } = await searchParams;
  const destination = merchantWorkspaceResume(resume);
  const failedAction = error === "registration_authenticator_required" ? "signup authenticator" :
    error === "registration_failed" ? "signup" :
    error === "merchant_sign_in_failed" ? "sign in" :
    error === "merchant_unavailable" ? "unavailable" : undefined;
  const session = await getMerchantPreviewSession();
  const explicitEntry = !destination && view !== "brief" && (intent === "signup" || intent === "signin");
  if (failedAction === "signup" || failedAction === "signup authenticator" || failedAction === "sign in" || (explicitEntry && !failedAction)) {
    return <MerchantOnboardingView accountEnabled={Boolean(session)} destination={destination}
      failedAction={failedAction} intent={intent === "signup" ? "signup" : "signin"} />;
  }
  if (session?.token) {
    const store = await session.runtime.readStore(session.token).catch(() => null);
    if (store && !failedAction && (destination || view !== "brief")) {
      redirect(destination ?? "/platform/app/workspace");
    }
    if (store) return <MerchantOnboardingView store={{ name: store.name, status: store.status }} />;
    return <MerchantOnboardingView accountEnabled destination={destination} failedAction={failedAction ?? "sign in"} />;
  }
  return <MerchantOnboardingView accountEnabled={Boolean(session) && view !== "brief"}
    destination={destination} failedAction={failedAction} intent={intent === "signup" ? "signup" : "signin"} />;
}
