import Link from "next/link";
import type { OwnerStoreSummary } from "@/lib/owner-store-summary-rpc";
import StoreSetupGuide from "./StoreSetupGuide";
import styles from "../../platform.module.css";

type Props =
  | { store: Pick<OwnerStoreSummary, "name" | "status">; failedAction?: never }
  | { store?: never; failedAction?: "signup" | "sign in" | "unavailable" };

export default function MerchantOnboardingView({ store, failedAction }: Props) {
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
      <div className={styles.onboardingGrid}>
        {store ? (
          <section className={styles.onboardingForm} aria-labelledby="registered-store-heading">
            <h2 id="registered-store-heading" className={styles.onboardingStoreName}>{store.name}</h2>
            <dl className={styles.onboardingSummary}>
              <div><dt>Store status</dt><dd>{store.status === "draft" ? "Draft" : "Active"}</dd></div>
            </dl>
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
