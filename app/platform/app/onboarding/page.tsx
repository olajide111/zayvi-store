import type { Metadata } from "next";
import Link from "next/link";
import StoreSetupGuide from "./StoreSetupGuide";
import styles from "../../platform.module.css";

export const metadata: Metadata = {
  title: "Prepare your store | Zayvi",
  description: "Prepare a store setup brief for the Zayvi merchant pilot.",
};

export default function MerchantOnboardingPage() {
  return (
    <div className={styles.innerPage}>
      <Link href="/platform/app" className={styles.textLink}>Merchant app</Link>
      <h1>Prepare your store<span>.</span></h1>
      <p className={styles.lead}>Put together a store brief before merchant signup opens. Your draft stays in this browser.</p>
      <div className={styles.onboardingGrid}>
        <StoreSetupGuide />
        <aside className={styles.onboardingChecklist} aria-labelledby="launch-prep-heading">
          <h2 id="launch-prep-heading">What to gather</h2>
          <ul>
            <li><strong>Products</strong><p>Names, prices, stock quantities and photos you can use.</p></li>
            <li><strong>Delivery</strong><p>Where you ship, who fulfils orders and what delivery costs.</p></li>
            <li><strong>A test order</strong><p>A product and delivery address you can use to check checkout and order reporting once your account is active.</p></li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
