import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { getMerchantPreviewRuntime } from "@/lib/merchant-preview-runtime-config";
import { merchantPreviewOrigin } from "@/lib/merchant-preview-connection";
import { MERCHANT_SESSION_COOKIE } from "@/lib/owner-auth-http";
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
  const runtime = getMerchantPreviewRuntime();
  const enabled = Boolean(runtime && (await headers()).get("host") === new URL(merchantPreviewOrigin).host);
  if (runtime && enabled) {
    const jar = await cookies();
    const sessions = jar.getAll(MERCHANT_SESSION_COOKIE);
    if (sessions.length === 1) {
      const store = await runtime.readStore(sessions[0].value).catch(() => null);
      if (store) return <MerchantOnboardingView store={{ name: store.name, status: store.status }} />;
      return <MerchantOnboardingView accountEnabled failedAction={failedAction ?? "sign in"} />;
    }
  }
  return <MerchantOnboardingView accountEnabled={enabled} failedAction={failedAction} />;
}
