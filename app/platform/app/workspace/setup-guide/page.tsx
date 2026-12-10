import Link from "next/link";
import { redirect } from "next/navigation";
import { getMerchantPreviewSession } from "../../merchant-session";
import styles from "../../../platform.module.css";

export default async function MerchantSetupGuide() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  return (
    <div className={styles.innerPage}>
      <Link className={styles.textLink} href="/platform/app/workspace">Back to store setup</Link>
      <h1>From setup to your first sale<span>.</span></h1>
      <div className={styles.onboardingAside}>
        <section className={styles.onboardingChecklist}>
          <h2>Add products and descriptions</h2>
          <p>Add the first product in Store setup. Open Catalogue to add more drafts and edit their descriptions.</p>
          <p>Write what the item is, its verified material and size, and what the buyer receives. AI could turn those facts into a first draft or flag missing details. AI drafting is not connected in this workspace. Review all copy before publishing.</p>
          <Link className={styles.textLink} href="/platform/app/workspace/catalogue">Open catalogue</Link>
        </section>
        <section className={styles.onboardingChecklist}>
          <h2>Choose where to sell</h2>
          <p>Choose United Kingdom (GBP) or Nigeria (NGN) when saving a draft. Preview the catalogue for either country. Prices, delivery and payment readiness must be set up for each country before it opens for selling.</p>
          <div className={styles.actions}>
            <Link className={styles.textLink} href="/platform/app/workspace/preview">Review products by country</Link>
            <Link className={styles.textLink} href="/platform/app/workspace/delivery?market=GB">Set UK delivery</Link>
            <Link className={styles.textLink} href="/platform/app/workspace/delivery?market=NG">Set Nigeria delivery</Link>
          </div>
        </section>
        <section className={styles.onboardingChecklist}>
          <h2>Review content and publishing</h2>
          <p>Open a theme demo to review the layout. A launch needs approved product copy, home and support pages, delivery and returns information, and verified payments. Edit the shared homepage headline and introduction, save a draft, then publish to your private Preview. Public launch and editing additional storefront pages are pending.</p>
          <div className={styles.actions}>
            <Link className={styles.textLink} href="/platform/app/workspace/themes">Browse themes</Link>
            <Link className={styles.textLink} href="/platform/app/workspace/content">Edit homepage content</Link>
          </div>
        </section>
        <section className={styles.onboardingChecklist}>
          <h2>Test checkout and payment</h2>
          <dl className={styles.onboardingSummary}>
            <div><dt>United Kingdom</dt><dd>Square Sandbox · GBP. Run a sample test or add a UK catalogue product to the bag in your private Preview. Save UK delivery settings to quote that product.</dd></div>
            <div><dt>Nigeria</dt><dd>Kredal Pay test mode · NGN. Add a Nigeria catalogue product to the bag and use an approved test connection with Nigeria delivery settings.</dd></div>
          </dl>
          <p>In each market, review the order total, complete the test payment with the provider, then confirm that Zayvi recorded it. Preview payments do not charge customers, settle to a bank account or dispatch goods.</p>
          <div className={styles.actions}>
            <Link className={styles.textLink} href="/platform/app/workspace/checkout?market=GB">Test UK checkout</Link>
            <Link className={styles.textLink} href="/platform/app/workspace/payments">Set up Nigeria test payments</Link>
            <Link className={styles.textLink} href="/platform/app/workspace/preview?market=NG">Choose a Nigeria product to test</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
