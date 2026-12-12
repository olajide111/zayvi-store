import Link from "next/link";
import { MERCHANT_REGISTRATION_START, MERCHANT_SIGN_IN_START, MERCHANT_SIGN_IN_LOGOUT } from "@/lib/owner-auth-http";
import type { OwnerStoreSummary } from "@/lib/owner-store-summary-rpc";
import MerchantAccountAction from "./MerchantAccountAction";
import StoreSetupGuide from "./StoreSetupGuide";
import styles from "../../platform.module.css";

type Props =
  | { store: Pick<OwnerStoreSummary, "name" | "status">; failedAction?: never; accountEnabled?: never; destination?: never }
  | { store?: never; accountEnabled?: boolean; destination?: string; failedAction?: "signup" | "sign in" | "unavailable" };

export default function MerchantOnboardingView({ store, failedAction, accountEnabled, destination }: Props) {
  return (
    <div className={styles.innerPage}>
      <Link href="/platform/app" className={styles.textLink}>Merchant app</Link>
      <h1>{store ? "Set up your store" : accountEnabled ? "Open your merchant workspace" : "Prepare your store"}<span>.</span></h1>
      <p className={styles.lead}>
        {store
          ? <>You’re signed in to <strong>{store.name}</strong>. Open your workspace to start your catalogue.</>
          : accountEnabled
            ? "Sign in to continue with your store, or create an account to start a new one."
            : "Plan your store details and save your brief in this browser."}
      </p>
      {store && <div className={styles.actions}><Link className={styles.primary} href="/platform/app/workspace">Open store workspace</Link></div>}
      {failedAction && (
        <p className={styles.onboardingNotice} role="alert">
          {failedAction === "unavailable"
            ? "Merchant account access is currently unavailable in Preview."
            : `We couldn’t complete ${failedAction === "signup" ? "signup" : "sign-in"}.`} You can still review your store brief below.
        </p>
      )}
      {accountEnabled && (
        <div className={styles.onboardingGrid}>
          <section className={styles.onboardingForm} aria-labelledby="merchant-sign-in-heading">
            <h2 id="merchant-sign-in-heading">Already have a store?</h2>
            <p>{destination ? "Sign in again to return to the page you opened." : "Use your merchant email and password. Have your authenticator ready."}</p>
            <MerchantAccountAction action={destination ? MERCHANT_SIGN_IN_START + "?" + new URLSearchParams({ resume: destination }) : MERCHANT_SIGN_IN_START} label="Sign in to your merchant account"
              pendingLabel="Opening secure sign-in…" primary />
          </section>
          <section className={styles.onboardingForm} aria-labelledby="merchant-account-heading">
            <h2 id="merchant-account-heading">Start a store</h2>
            <form action={MERCHANT_REGISTRATION_START} method="post">
              <label htmlFor="merchant-store-name">Store name</label>
              <input id="merchant-store-name" name="storeName" required maxLength={80} autoComplete="organization" />
              <button className={styles.onboardingSecondary} type="submit">Create merchant account</button>
            </form>
            <details className={styles.onboardingRecovery} open={failedAction === "signup" || undefined}>
              <summary>Verified your email but setup failed?</summary>
              <p>Use the same email to finish linking your merchant account to a store.</p>
              <form action={MERCHANT_REGISTRATION_START} method="post">
                <input type="hidden" name="mode" value="resume" />
                <label htmlFor="merchant-recovery-store-name">Store name</label>
                <input id="merchant-recovery-store-name" name="storeName" required maxLength={80} autoComplete="organization" />
                <button className={styles.onboardingSecondary} type="submit">Finish account setup</button>
              </form>
            </details>
          </section>
        </div>
      )}
      <div className={styles.onboardingGrid}>
        <StoreSetupGuide linkedStoreName={store?.name} />
        <div className={styles.onboardingAside}>
          {store && (
            <section className={styles.onboardingForm} aria-labelledby="registered-store-heading">
              <h2 id="registered-store-heading" className={styles.onboardingStoreName}>{store.name}</h2>
              <dl className={styles.onboardingSummary}>
                <div><dt>Store status</dt><dd>{store.status === "draft" ? "Draft" : "Active"}</dd></div>
              </dl>
              {store.status === "draft" && <p>Your store is linked to your account and is still in setup.</p>}
              <MerchantAccountAction action={MERCHANT_SIGN_IN_LOGOUT} label="Sign out" pendingLabel="Signing out…" />
            </section>
          )}
          <aside className={styles.onboardingChecklist} aria-labelledby="launch-prep-heading">
            <h2 id="launch-prep-heading">Store setup checklist</h2>
            <ol>
              <li><strong>Save your store brief</strong><p>Choose your category, first market and fulfilment method.</p></li>
              <li><strong>Prepare products and delivery</strong><p>Gather product photos, prices and stock, then decide where you’ll ship and what delivery costs.</p></li>
              <li><strong>Plan a test order</strong><p>When checkout is ready, use a sample order to check delivery and order reporting.</p></li>
            </ol>
          </aside>
        </div>
      </div>
    </div>
  );
}
