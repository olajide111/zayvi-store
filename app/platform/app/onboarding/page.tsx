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
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await searchParams;
  const failedAction = error === "registration_failed" ? "signup" :
    error === "merchant_sign_in_failed" ? "sign in" :
    error === "merchant_unavailable" ? "unavailable" : undefined;
  const session = await getMerchantPreviewSession();
  if (session?.token) {
    const store = await session.runtime.readStore(session.token).catch(() => null);
    if (store) return <MerchantOnboardingView store={{ name: store.name, status: store.status }} />;
    return <MerchantOnboardingView accountEnabled failedAction={failedAction ?? "sign in"} />;
  }
  return <MerchantOnboardingView accountEnabled={Boolean(session)} failedAction={failedAction} />;
}
