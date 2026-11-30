import Link from "next/link";
import { MERCHANT_REGISTRATION_START, MERCHANT_SIGN_IN_START, MERCHANT_SIGN_IN_LOGOUT } from "@/lib/owner-auth-http";
import type { OwnerStoreSummary } from "@/lib/owner-store-summary-rpc";
import StoreSetupGuide from "./StoreSetupGuide";
import styles from "../../platform.module.css";

type Props =
  | { store: Pick<OwnerStoreSummary, "name" | "status">; failedAction?: never; accountEnabled?: never }
  | { store?: never; accountEnabled?: boolean; failedAction?: "signup" | "sign in" | "unavailable" };

export default function MerchantOnboardingView({ store, failedAction, accountEnabled }: Props) {
  return (
    <div className={styles.innerPage}>
      <Link href="/platform/app" className={styles.textLink}>Merchant app</Link>
      <h1>{store ? "Set up your store" : "Prepare your store"}<span>.</span></h1>
      <p className={styles.lead}>
        {store
          ? "Your store is linked to your merchant account."
          : "Prepare your store details. Your brief stays in this browser."}
      </p>
      {failedAction && (
        <p className={styles.onboardingNotice} role="alert">
          {failedAction === "unavailable"
            ? "Merchant account access is currently unavailable in Preview."
            : `We couldn’t complete ${failedAction === "signup" ? "signup" : "sign-in"}.`} You can still review your store brief below.
        </p>
      )}
      {accountEnabled && (
        <section className={styles.onboardingForm} aria-labelledby="merchant-account-heading">
          <h2 id="merchant-account-heading">Merchant Preview account</h2>
          <form action={MERCHANT_REGISTRATION_START} method="post">
            <label htmlFor="merchant-store-name">Store name</label>
            <input id="merchant-store-name" name="storeName" required maxLength={80} autoComplete="organization" />
            <div className={styles.actions}>
              <button className={styles.primary} type="submit">Create merchant account</button>
              <button className={styles.textLink} type="submit" name="mode" value="resume">Finish setup with an existing account</button>
            </div>
          </form>
          <p>If you already verified your email during signup, finish setup using that same account.</p>
          <form action={MERCHANT_SIGN_IN_START} method="post">
            <button className={styles.textLink} type="submit">Sign in to your merchant account</button>
          </form>
        </section>
      )}
      <div className={styles.onboardingGrid}>
        {store ? (
          <section className={styles.onboardingForm} aria-labelledby="registered-store-heading">
            <h2 id="registered-store-heading" className={styles.onboardingStoreName}>{store.name}</h2>
            <dl className={styles.onboardingSummary}>
              <div><dt>Store status</dt><dd>{store.status === "draft" ? "Draft" : "Active"}</dd></div>
            </dl>
            <form action={MERCHANT_SIGN_IN_LOGOUT} method="post">
              <button className={styles.textLink} type="submit">Sign out</button>
            </form>
          </section>
        ) : <StoreSetupGuide />}
        <aside className={styles.onboardingChecklist} aria-labelledby="launch-prep-heading">
          <h2 id="launch-prep-heading">What to gather</h2>
          <ul>
            <li><strong>Products</strong><p>Names, prices, stock quantities and photos you can use.</p></li>
            <li><strong>Delivery</strong><p>Where you ship, who fulfils orders and what delivery costs.</p></li>
            <li><strong>A test order</strong><p>A product and delivery address you can use to check checkout and order reporting.</p></li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
