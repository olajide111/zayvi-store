import { redirect } from "next/navigation";
import { merchantWorkspaceResume } from "@/lib/merchant-workspace-resume";
import type { Metadata } from "next";
import { getMerchantPreviewSession } from "../merchant-session";
import MerchantOnboardingView from "./MerchantOnboardingView";

export const metadata: Metadata = {
  title: "Prepare your store | Zayvi",
  description: "Prepare a store setup brief for the Zayvi merchant pilot.",
};

export default async function MerchantOnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; resume?: string | string[]; view?: string | string[]; intent?: string | string[] }>;
}) {
  const { error, resume, view, intent } = await searchParams;
  const destination = merchantWorkspaceResume(resume);
  const failedAction = error === "registration_failed" ? "signup" :
    error === "merchant_sign_in_failed" ? "sign in" :
    error === "merchant_unavailable" ? "unavailable" : undefined;
  const session = await getMerchantPreviewSession();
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
