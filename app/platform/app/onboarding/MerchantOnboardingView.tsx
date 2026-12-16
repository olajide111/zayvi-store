import Image from "next/image";
import Link from "next/link";
import { MERCHANT_REGISTRATION_START, MERCHANT_SIGN_IN_START, MERCHANT_SIGN_IN_LOGOUT } from "@/lib/owner-auth-http";
import type { OwnerStoreSummary } from "@/lib/owner-store-summary-rpc";
import MerchantAccountAction from "./MerchantAccountAction";
import StoreSetupGuide from "./StoreSetupGuide";
import styles from "../../platform.module.css";
import s from "./merchant-entry.module.css";

type Failure = "signup" | "sign in" | "unavailable";
type Props =
  | { store: Pick<OwnerStoreSummary, "name" | "status">; failedAction?: never; accountEnabled?: never; destination?: never; intent?: never }
  | { store?: never; accountEnabled?: boolean; destination?: string; failedAction?: Failure; intent?: "signup" | "signin" };

export default function MerchantOnboardingView({ store, failedAction, accountEnabled, destination, intent }: Props) {
  const signingUp = accountEnabled && (failedAction === "signup" || (!destination && failedAction !== "sign in" && intent === "signup"));
  const signInAction = destination ? MERCHANT_SIGN_IN_START + "?" + new URLSearchParams({ resume: destination }) : MERCHANT_SIGN_IN_START;
  const failedMessage = failedAction === "unavailable"
    ? "Merchant account access is currently unavailable in Preview."
    : failedAction === "signup" ? "We couldn’t complete signup. Try again or resume setup if you already verified your email."
      : failedAction ? "We couldn’t complete sign-in. Check your email and authenticator, then try again." : undefined;

  return (
    <div className={s.entry}>
      <section className={s.card} aria-labelledby="merchant-entry-heading">
        <Link href="/platform" className={s.textLink}>Zayvi for merchants</Link>
        <h1 id="merchant-entry-heading">{store ? "Your store brief" : signingUp ? "Start your store" : accountEnabled ? "Sign in to Zayvi" : "Prepare your store"}</h1>
        {failedMessage && <p className={s.error} role="alert">{failedMessage}</p>}
        {store ? (
          <>
            <p>You’re signed in to <strong>{store.name}</strong>.</p>
            <dl className={styles.onboardingSummary}><div><dt>Store status</dt><dd>{store.status === "draft" ? "Draft" : "Active"}</dd></div></dl>
            <div className={s.actions}>
              <Link className={s.primary} href="/platform/app/workspace">Open store workspace</Link>
              <MerchantAccountAction action={MERCHANT_SIGN_IN_LOGOUT} label="Sign out" pendingLabel="Signing out…" />
            </div>
          </>
        ) : signingUp ? (
          <>
            <p>Name your shop to begin. Then verify your email and set up your authenticator before opening your workspace.</p>
            <MerchantAccountAction action={MERCHANT_REGISTRATION_START} label="Create merchant account" pendingLabel="Opening secure signup…" primary>
              <label htmlFor="merchant-store-name">Store name</label>
              <input id="merchant-store-name" name="storeName" required maxLength={80} autoComplete="organization" />
            </MerchantAccountAction>
            <p className={s.switch}>Already have a store? <Link href="/platform/app/onboarding?intent=signin">Sign in</Link></p>
            <details className={s.details} open={failedAction === "signup" || undefined}>
              <summary>Already verified your email?</summary>
              <p>Use the email you signed up with to finish linking your store.</p>
              <MerchantAccountAction action={MERCHANT_REGISTRATION_START} label="Finish account setup" pendingLabel="Opening secure sign-in…">
                <input type="hidden" name="mode" value="resume" />
                <label htmlFor="merchant-recovery-store-name">Store name</label>
                <input id="merchant-recovery-store-name" name="storeName" required maxLength={80} autoComplete="organization" />
              </MerchantAccountAction>
            </details>
          </>
        ) : accountEnabled ? (
          <>
            <p>{destination ? "Sign in again to return to the page you opened." : "Use your merchant email and password. Have your authenticator ready."}</p>
            <MerchantAccountAction action={signInAction} label="Sign in to your merchant account" pendingLabel="Opening secure sign-in…" primary />
            <p className={s.switch}>New to Zayvi? <Link href="/platform/app/onboarding?intent=signup">Create a merchant account</Link></p>
          </>
        ) : <p>Use this brief to plan your store name, first market and fulfilment. It saves in this browser.</p>}
        {!store && accountEnabled && <p className={s.small}>Need help signing in? <a href="mailto:hello@zayvi.store">Contact support</a>.</p>}
      </section>
      <aside className={s.aside}>
        <div className={s.photo}><Image src="/demo-photos/textiles-detail.webp" alt="" fill sizes="(max-width: 800px) 100vw, 40vw" /></div>
        <div className={s.asideCopy}>
          <h2>Set up at your pace</h2>
          <ol><li>Add a product in GBP or NGN.</li><li>Design your shop and set delivery.</li><li>Check the buyer journey in Preview.</li></ol>
        </div>
      </aside>
      {store || !accountEnabled ? <div className={s.brief}><StoreSetupGuide linkedStoreName={store?.name} /></div>
        : <details className={s.brief}><summary>Prepare a store brief first</summary><StoreSetupGuide /></details>}
    </div>
  );
}
