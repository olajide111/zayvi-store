import type { Metadata } from "next";
import { MERCHANT_SIGN_IN_START } from "@/lib/owner-auth-http";
import { getMerchantPreviewSession } from "./merchant-session";
import MerchantAccountAction from "./onboarding/MerchantAccountAction";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import styles from "../platform.module.css";

export const metadata: Metadata = {
  title: "Merchant app | Zayvi",
  description: "Enter the existing Zayvi merchant workspace or enquire about the merchant pilot.",
};

export default async function MerchantEntry() {
  const session = await getMerchantPreviewSession();
  const previewAccess = Boolean(session);
  const workspaceHref = "/platform/app/workspace";
  const onboardingHref = "/platform/app/onboarding";
  return (
    <div className={styles.innerPage}>
      <section className={styles.merchantHero} aria-labelledby="merchant-app-title">
        <div className={styles.merchantHeroCopy}>
          <p className={styles.kicker}>Merchant app</p>
          <h1 id="merchant-app-title">Manage your Zayvi shop<span>.</span></h1>
          <p className={styles.lead}>
            {session?.token
              ? "Open your workspace to manage your catalogue, delivery and test orders."
              : previewAccess
                ? "Sign in to your existing store or create a merchant account in Preview."
                : "Request pilot access to set up a merchant workspace for your store."}
          </p>
          <div className={styles.actions}>
            {session?.token ? (
              <Link className={styles.primary} href={workspaceHref}>Open your workspace <ArrowRight size={17} aria-hidden /></Link>
            ) : previewAccess ? (
              <>
                <MerchantAccountAction action={MERCHANT_SIGN_IN_START} label="Sign in" pendingLabel="Opening sign-in…" primary />
                <Link className={styles.textLink} href={`${onboardingHref}#merchant-account-heading`}>Create a merchant account</Link>
              </>
            ) : (
              <Link className={styles.primary} href="#pilot-access">Get pilot access <ArrowRight size={17} aria-hidden /></Link>
            )}
          </div>
        </div>
        <div className={styles.merchantHeroPhoto}>
          <Image src="/demo-photos/textiles-detail.webp" alt="" fill sizes="(max-width: 760px) 100vw, 40vw" />
        </div>
      </section>
      <div className={styles.merchantAccess}>
        {!previewAccess && <section id="pilot-access" className={styles.merchantAccessCard}>
          <h2>Get pilot access</h2>
          <p>Request an invitation by email. Self-service signup is still in testing.</p>
          <a className={styles.primary} href="mailto:hello@zayvi.store?subject=Zayvi%20merchant%20pilot">Request pilot access <ArrowRight size={17} aria-hidden /></a>
        </section>}
        {session?.token ? <>
          <section className={styles.merchantAccessCard}>
            <h2>Preview your shop</h2>
            <p>See your catalogue as a buyer in the United Kingdom or Nigeria.</p>
            <Link className={styles.textLink} href={`${workspaceHref}/preview`}>Open your store preview <ArrowRight size={17} aria-hidden /></Link>
          </section>
          <section className={styles.merchantAccessCard}>
            <h2>Test Nigeria checkout</h2>
            <p>Set up delivery and connect Kredal Pay in test mode before checking out with a Nigeria product.</p>
            <Link className={styles.textLink} href={`${workspaceHref}/payments`}>Open Kredal Pay setup <ArrowRight size={17} aria-hidden /></Link>
          </section>
        </> : <section className={styles.merchantAccessCard}>
          <h2>Prepare your store brief</h2>
          <p>Capture your business name, industry and design preferences. Your brief saves in this browser.</p>
          <Link className={styles.textLink} href={`${onboardingHref}?view=brief#store-brief-heading`}>Open store brief <ArrowRight size={17} aria-hidden /></Link>
        </section>}
      </div>
      <section id="store-setup" className={styles.innerSection}>
        <h2>Set up your store</h2>
        <p>After signing in, you can add your first product and set up delivery and test payments in your merchant workspace.</p>
        <ol className={styles.steps}>
          <li><h3>Describe your business</h3><p>Enter your store name, what you sell and the style you want for your shop.</p></li>
          <li><h3>Prepare your storefront</h3><p>Review your theme, catalogue, selling markets and delivery options.</p></li>
          <li><h3>Review a test order</h3><p>Check payment status in Preview after testing with Square for the UK or Kredal Pay for Nigeria.</p></li>
        </ol>
        {session?.token && <div className={styles.actions}>
          <Link className={styles.textLink} href={`${workspaceHref}/setup-guide`}>Open setup guide <ArrowRight size={17} aria-hidden /></Link>
        </div>}
      </section>
    </div>
  );
}
