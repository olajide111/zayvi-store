import type { Metadata } from "next";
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
  return <MerchantOnboardingView registrationFailed={error === "registration_failed"} />;
}
