import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { getMerchantPreviewSession } from "./merchant-session";
import s from "./onboarding/merchant-entry.module.css";

export const metadata: Metadata = {
  title: "Merchant app | Zayvi",
  description: "Sign in to your Zayvi merchant workspace or request pilot access.",
};

export default async function MerchantEntry() {
  const session = await getMerchantPreviewSession();
  if (session?.token) redirect("/platform/app/workspace");
  if (session) redirect("/platform/app/onboarding?intent=signin");

  return (
    <section className={s.pilot} id="pilot-access">
      <Link className={s.textLink} href="/platform">Back to Zayvi for merchants</Link>
      <h1>Request merchant pilot access</h1>
      <p>Tell us what you sell and whether you’re starting in the UK, Nigeria or both. We’ll confirm your setup, pricing and next steps before you commit.</p>
      <a className={s.primary} href="mailto:hello@zayvi.store?subject=Zayvi%20merchant%20pilot%20access">Email the merchant team <ArrowRight size={18} aria-hidden /></a>
      <Link className={s.textLink} href="/platform/app/onboarding?view=brief">Prepare a store brief</Link>
    </section>
  );
}
