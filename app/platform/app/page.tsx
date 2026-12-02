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
  return (
    <div className={styles.innerPage}>
      <section className={styles.merchantHero} aria-labelledby="merchant-app-title">
        <div className={styles.merchantHeroCopy}>
          <p className={styles.kicker}>Merchant app</p>
          <h1 id="merchant-app-title">Manage your Zayvi shop<span>.</span></h1>
          <p className={styles.lead}>Create a merchant account or sign in to continue setting up your store.</p>
          <div className={styles.actions}>
            {session?.token ? (
              <Link className={styles.primary} href="/platform/app/workspace">Open your workspace <ArrowRight size={17} aria-hidden /></Link>
            ) : previewAccess ? (
              <>
                <MerchantAccountAction action={MERCHANT_SIGN_IN_START} label="Sign in" pendingLabel="Opening sign-in…" primary />
                <Link className={styles.textLink} href="/platform/app/onboarding">Create an account</Link>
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
        <section id="pilot-access" className={styles.merchantAccessCard}>
          <h2>Get pilot access</h2>
          <p>Request an invitation by email. Self-service signup is still in testing.</p>
          <a className={styles.primary} href="mailto:hello@zayvi.store?subject=Zayvi%20merchant%20pilot">Request pilot access <ArrowRight size={17} aria-hidden /></a>
        </section>
        <section className={styles.merchantAccessCard}>
          <h2>Prepare your store brief</h2>
          <p>Capture your business name, industry and design preferences. Your brief saves in this browser.</p>
          <Link className={styles.textLink} href="/platform/app/onboarding">Open store brief <ArrowRight size={17} aria-hidden /></Link>
        </section>
      </div>
      <section id="store-setup" className={styles.innerSection}>
        <h2>Set up your store</h2>
        <p>After signing in, you can add your first product and set up delivery and test payments in your merchant workspace.</p>
        <ol className={styles.steps}>
          <li><h3>Describe your business</h3><p>Enter your store name, what you sell and the style you want for your shop.</p></li>
          <li><h3>Prepare your storefront</h3><p>Review your theme, catalogue, selling markets and delivery options.</p></li>
          <li><h3>Review a test order</h3><p>Check the merchant workflow through fulfilment and sales reporting.</p></li>
        </ol>
        <div className={styles.actions}>
          <Link className={styles.primary} href={previewAccess ? "/platform/app/onboarding" : "#pilot-access"}>Open store setup <ArrowRight size={17} aria-hidden /></Link>
        </div>
      </section>
    </div>
  );
}
